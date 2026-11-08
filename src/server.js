require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { getDb, all, get, run, saveDb, closeDb, DB_PATH } = require('./db');
const { cents, eur, eurFmt, postSalesInvoice, postSalesInvoiceCancellation, postPurchaseInvoice, postPurchaseInvoiceCancellation, postCashBankTx, repostCashBankTx, accountBalances } = require('./accounting');
const { importNutifixLog } = require('./import-nutifix');
const { importBankCsv } = require('./import-bank');

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => cb(null, Date.now() + '-' + Math.random().toString(36).slice(2) + path.extname(file.originalname || ''))
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/public', express.static(path.join(__dirname, 'public')));
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
const sessionSecret = process.env.SESSION_SECRET || 'dev-secret-muuda-tootmises';
const usingDevSecret = !process.env.SESSION_SECRET || sessionSecret === 'dev-secret-muuda-tootmises';
app.use(session({
  name: 'mr.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 8, // 8h
    secure: process.env.NODE_ENV === 'production' && process.env.HTTPS === '1'
  }
}));

// Simple in-memory login rate limit (demo/single instance)
const loginAttempts = new Map();
function loginRateLimit(req, res, next) {
  const key = `${req.ip}|${String(req.body && req.body.username || '').toLowerCase()}`;
  const now = Date.now();
  const entry = loginAttempts.get(key) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (now > entry.resetAt) { entry.count = 0; entry.resetAt = now + 15 * 60 * 1000; }
  if (entry.count >= 10) {
    return res.status(429).render('login', { error: 'Liiga palju sisselogimiskatseid. Proovi hiljem uuesti (15 min).' });
  }
  req._loginLimitKey = key;
  req._loginLimitEntry = entry;
  next();
}
function noteLoginFailure(req) {
  if (!req._loginLimitKey) return;
  const e = req._loginLimitEntry; e.count++; loginAttempts.set(req._loginLimitKey, e);
}
function clearLoginFailures(req) {
  if (req._loginLimitKey) loginAttempts.delete(req._loginLimitKey);
}

// CSRF (synchronizer token). Multipart routes verify manually after multer.
function ensureCsrf(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString('hex');
  return req.session.csrfToken;
}
function verifyCsrf(req) {
  const token = ensureCsrf(req);
  const sent = (req.body && req.body._csrf) || req.query._csrf || req.headers['x-csrf-token'];
  return typeof sent === 'string' && sent.length > 0 && crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(token));
}
app.use((req, res, next) => {
  res.locals.csrfToken = req.session ? ensureCsrf(req) : '';
  res.locals.usingDevSecret = usingDevSecret;
  if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
  if (req.is('multipart/form-data')) return next(); // verified in multipart route handlers
  if (!verifyCsrf(req)) return res.status(403).send('Vigane või puuduv turvatoken (CSRF). Värskenda lehte ja proovi uuesti.');
  next();
});

function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.redirect('/login');
}
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.appName = process.env.APP_NAME || 'MinuRaamatupidamine';
  res.locals.eur = eurFmt; // Estonian display (comma)
  res.locals.notice = 'PROTOTÜÜP/DEMO. Mitte pärisandmed. Enne päriskasutust vaja Eesti vastavuse ja turvalisuse ülevaatust.';
  next();
});

app.get('/health', (req, res) => res.status(200).json({ ok: true, app: process.env.APP_NAME || 'MinuRaamatupidamine' }));

app.get('/login', (req, res) => res.render('login', { error: null }));
app.post('/login', loginRateLimit, async (req, res) => {
  await getDb();
  const { username, password } = req.body;
  const user = get('SELECT * FROM users WHERE username = ?', [username]);
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    noteLoginFailure(req);
    audit(req, 'login_fail', { username: String(username||'').slice(0,80) });
    return res.status(401).render('login', { error: 'Vale kasutajanimi või parool.' });
  }
  clearLoginFailures(req);
  req.session.regenerate((err) => {
    if (err) console.error(err);
    req.session.userId = user.id;
    req.session.user = { id: user.id, username: user.username, display_name: user.display_name };
    ensureCsrf(req);
    audit(req, 'login_ok', { username: user.username });
    res.redirect('/');
  });
});
app.post('/logout', requireAuth, (req, res) => { audit(req, 'logout', {}); req.session.destroy(() => res.redirect('/login')); });

app.get('/', requireAuth, async (req, res) => {
  await getDb();
  const sales = get('SELECT COUNT(*) c, COALESCE(SUM(subtotal_cents),0) s FROM sales_invoices') || { c: 0, s: 0 };
  const purchases = get('SELECT COUNT(*) c, COALESCE(SUM(total_cents),0) s FROM purchase_invoices') || { c: 0, s: 0 };
  const cash = get("SELECT COALESCE(SUM(CASE WHEN direction='in' THEN amount_cents ELSE -amount_cents END),0) s FROM cash_bank_tx") || { s: 0 };
  const journals = get('SELECT COUNT(*) c FROM journals') || { c: 0 };
  res.render('dashboard', { sales, purchases, cash, journals });
});

// Contacts helper
app.post('/contacts', requireAuth, async (req, res) => {
  await getDb();
  const { name, reg_code, type } = req.body;
  if (name) run('INSERT INTO contacts(name,reg_code,type) VALUES (?,?,?)', [name, reg_code || null, type === 'supplier' ? 'supplier' : 'customer']);
  res.redirect(req.get('Referrer') || '/');
});

// Sales invoices
app.get('/sales', requireAuth, async (req, res) => {
  await getDb();
  const { q, status, from, to } = req.query;
  const where = [], params = [];
  if (q) { where.push('(s.number LIKE ? OR c.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  if (status) { where.push('s.status = ?'); params.push(status); }
  if (from) { where.push('s.issue_date >= ?'); params.push(from); }
  if (to) { where.push('s.issue_date <= ?'); params.push(to); }
  const sql = 'SELECT s.*, c.name contact_name, COALESCE((SELECT SUM(amount_cents) FROM cash_bank_tx WHERE direction=\'in\' AND ref_type=\'sales_invoice\' AND ref_id=s.id),0) paid_cents FROM sales_invoices s LEFT JOIN contacts c ON c.id=s.contact_id' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY s.issue_date DESC, s.id DESC';
  const rows = all(sql, params);
  const customers = all("SELECT * FROM contacts WHERE type='customer' ORDER BY name");
  const today = new Date().toISOString().slice(0,10);
  res.render('sales', { rows, customers, today, filters: { q: q||'', status: status||'', from: from||'', to: to||'' } });
});
app.post('/sales', requireAuth, async (req, res) => {
  await getDb();
  const { number, contact_id, issue_date, due_date, description, line_desc, qty, unit_price } = req.body;
  const unit = cents(unit_price);
  const q = Number(qty || 1);
  const total = Math.round(q * unit);
  const inv = run('INSERT INTO sales_invoices(number,contact_id,issue_date,due_date,description,subtotal_cents,status) VALUES (?,?,?,?,?,?,?)',
    [number || `M-${Date.now()}`, contact_id || null, issue_date || new Date().toISOString().slice(0,10), due_date || null, description || null, total, 'sent']);
  run('INSERT INTO sales_invoice_lines(invoice_id,description,qty,unit_price_cents,line_total_cents) VALUES (?,?,?,?,?)',
    [inv.lastInsertRowid, line_desc || description || 'Teenus', q, unit, total]);
  try { postSalesInvoice(inv.lastInsertRowid); } catch (e) { console.error(e); }
  audit(req,'sales_create',{id:inv.lastInsertRowid,number});
  res.redirect('/sales');
});
function refreshSalesInvoiceStatus(invoiceId) {
  const inv = get('SELECT subtotal_cents, status FROM sales_invoices WHERE id=?', [invoiceId]);
  if (!inv) return;
  const paid = get("SELECT COALESCE(SUM(amount_cents),0) s FROM cash_bank_tx WHERE direction='in' AND ref_type='sales_invoice' AND ref_id=?", [invoiceId]);
  const paidC = paid ? paid.s : 0;
  let status = inv.status;
  if (paidC <= 0) status = (status === 'paid' || status === 'partial') ? 'sent' : status;
  else if (paidC >= inv.subtotal_cents) status = 'paid';
  else status = 'partial';
  run('UPDATE sales_invoices SET status=? WHERE id=?', [status, invoiceId]);
}
function refreshPurchaseInvoiceStatus(invoiceId) {
  const inv = get('SELECT total_cents, status FROM purchase_invoices WHERE id=?', [invoiceId]);
  if (!inv) return;
  const paid = get("SELECT COALESCE(SUM(amount_cents),0) s FROM cash_bank_tx WHERE direction='out' AND ref_type='purchase_invoice' AND ref_id=?", [invoiceId]);
  const paidC = paid ? paid.s : 0;
  let status = inv.status;
  if (paidC <= 0) status = (status === 'paid' || status === 'partial') ? 'received' : status;
  else if (paidC >= inv.total_cents) status = 'paid';
  else status = 'partial';
  run('UPDATE purchase_invoices SET status=? WHERE id=?', [status, invoiceId]);
}
app.post('/sales/:id/payment', requireAuth, async (req, res) => {
  await getDb();
  const inv = get('SELECT * FROM sales_invoices WHERE id=?', [req.params.id]);
  if (!inv) return res.redirect('/sales');
  const { tx_date, account_code, amount } = req.body;
  const amountC = amount ? cents(amount) : inv.subtotal_cents;
  const tx = run('INSERT INTO cash_bank_tx(tx_date,account_code,direction,amount_cents,description,ref_type,ref_id) VALUES (?,?,?,?,?,?,?)',
    [tx_date || new Date().toISOString().slice(0,10), account_code || '1000', 'in', amountC, `Laekumine arve ${inv.number} eest`, 'sales_invoice', inv.id]);
  try { postCashBankTx(tx.lastInsertRowid); } catch (e) { console.error(e); }
  refreshSalesInvoiceStatus(inv.id);
  audit(req,'sales_payment',{invoice_id:inv.id,tx_id:tx.lastInsertRowid});
  res.redirect('/sales');
});
app.post('/sales/:id/cancel', requireAuth, async (req, res) => {
  await getDb();
  try {
    postSalesInvoiceCancellation(Number(req.params.id));
    run('UPDATE sales_invoices SET status=? WHERE id=?', ['cancelled', Number(req.params.id)]);
    audit(req,'sales_cancel',{id:Number(req.params.id)});
  } catch (e) { console.error(e); }
  res.redirect('/sales');
});
app.post('/purchases/:id/payment', requireAuth, async (req, res) => {
  await getDb();
  const inv = get('SELECT * FROM purchase_invoices WHERE id=?', [req.params.id]);
  if (!inv) return res.redirect('/purchases');
  const { tx_date, account_code, amount } = req.body;
  const amountC = amount ? cents(amount) : inv.total_cents;
  const tx = run('INSERT INTO cash_bank_tx(tx_date,account_code,direction,amount_cents,description,ref_type,ref_id) VALUES (?,?,?,?,?,?,?)',
    [tx_date || new Date().toISOString().slice(0,10), account_code || '1000', 'out', amountC, `Makse ostuarve ${inv.number || inv.id} eest`, 'purchase_invoice', inv.id]);
  try { postCashBankTx(tx.lastInsertRowid); } catch (e) { console.error(e); }
  refreshPurchaseInvoiceStatus(inv.id);
  audit(req,'purchase_payment',{invoice_id:inv.id,tx_id:tx.lastInsertRowid});
  res.redirect('/purchases');
});
app.post('/purchases/:id/cancel', requireAuth, async (req, res) => {
  await getDb();
  try {
    postPurchaseInvoiceCancellation(Number(req.params.id));
    run('UPDATE purchase_invoices SET status=? WHERE id=?', ['cancelled', Number(req.params.id)]);
    audit(req,'purchase_cancel',{id:Number(req.params.id)});
  } catch (e) { console.error(e); }
  res.redirect('/purchases');
});

// Purchase invoices
app.get('/purchases', requireAuth, async (req, res) => {
  await getDb();
  const { q, status, from, to } = req.query;
  const where = [], params = [];
  if (q) { where.push('(p.number LIKE ? OR c.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  if (status) { where.push('p.status = ?'); params.push(status); }
  if (from) { where.push('p.issue_date >= ?'); params.push(from); }
  if (to) { where.push('p.issue_date <= ?'); params.push(to); }
  const sql = 'SELECT p.*, c.name contact_name, COALESCE((SELECT SUM(amount_cents) FROM cash_bank_tx WHERE direction=\'out\' AND ref_type=\'purchase_invoice\' AND ref_id=p.id),0) paid_cents FROM purchase_invoices p LEFT JOIN contacts c ON c.id=p.contact_id' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY p.issue_date DESC, p.id DESC';
  const rows = all(sql, params);
  const suppliers = all("SELECT * FROM contacts WHERE type='supplier' ORDER BY name");
  const today = new Date().toISOString().slice(0,10);
  res.render('purchases', { rows, suppliers, today, filters: { q: q||'', status: status||'', from: from||'', to: to||'' } });
});
app.post('/purchases', requireAuth, async (req, res) => {
  await getDb();
  const { number, contact_id, issue_date, due_date, description, total } = req.body;
  const totalC = cents(total);
  const inv = run('INSERT INTO purchase_invoices(number,contact_id,issue_date,due_date,description,total_cents,status) VALUES (?,?,?,?,?,?,?)',
    [number || null, contact_id || null, issue_date || new Date().toISOString().slice(0,10), due_date || null, description || null, totalC, 'received']);
  try { postPurchaseInvoice(inv.lastInsertRowid); } catch (e) { console.error(e); }
  audit(req,'purchase_create',{id:inv.lastInsertRowid});
  res.redirect('/purchases');
});

// Bank/cash
function cashBankMatchSuggestions() {
  const suggestions = [];
  const unlinkedIn = all("SELECT * FROM cash_bank_tx WHERE direction='in' AND (ref_type IS NULL OR ref_type='') ORDER BY tx_date DESC, id DESC");
  const openSales = all("SELECT id, number, subtotal_cents, status FROM sales_invoices WHERE status IN ('sent','partial') ORDER BY issue_date");
  for (const tx of unlinkedIn) {
    const matches = openSales.filter(s => s.subtotal_cents === tx.amount_cents);
    if (matches.length) suggestions.push({ tx, ref_type: 'sales_invoice', matches });
  }
  const unlinkedOut = all("SELECT * FROM cash_bank_tx WHERE direction='out' AND (ref_type IS NULL OR ref_type='') ORDER BY tx_date DESC, id DESC");
  const openPurch = all("SELECT id, number, total_cents, status FROM purchase_invoices WHERE status IN ('received','partial') ORDER BY issue_date");
  for (const tx of unlinkedOut) {
    const matches = openPurch.filter(p => p.total_cents === tx.amount_cents);
    if (matches.length) suggestions.push({ tx, ref_type: 'purchase_invoice', matches });
  }
  return suggestions;
}
app.get('/cash-bank', requireAuth, async (req, res) => {
  await getDb();
  const { direction, ref_type, from, to } = req.query;
  const where = [], params = [];
  if (direction) { where.push('direction = ?'); params.push(direction); }
  if (ref_type) { where.push('ref_type = ?'); params.push(ref_type); }
  if (from) { where.push('tx_date >= ?'); params.push(from); }
  if (to) { where.push('tx_date <= ?'); params.push(to); }
  const sql = 'SELECT * FROM cash_bank_tx' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY tx_date DESC, id DESC';
  const rows = all(sql, params);
  const sales = all('SELECT id, number, subtotal_cents FROM sales_invoices ORDER BY issue_date DESC, id DESC');
  const purchases = all('SELECT id, number, total_cents FROM purchase_invoices ORDER BY id DESC');
  const suggestions = cashBankMatchSuggestions();
  res.render('cash-bank', { rows, sales, purchases, filters: { direction: direction||'', ref_type: ref_type||'', from: from||'', to: to||'' }, bankResult: null, bankError: null, suggestions });
});
app.post('/cash-bank', requireAuth, async (req, res) => {
  await getDb();
  let { tx_date, account_code, direction, amount, description, ref_type, ref_id } = req.body;
  // support combined "type:id" from UI
  if (typeof ref_id === 'string' && ref_id.includes(':')) {
    const [t, id] = ref_id.split(':');
    if (!ref_type) ref_type = t;
    ref_id = id;
  }
  if (ref_type && !ref_id) ref_type = null;
  const tx = run('INSERT INTO cash_bank_tx(tx_date,account_code,direction,amount_cents,description,ref_type,ref_id) VALUES (?,?,?,?,?,?,?)',
    [tx_date || new Date().toISOString().slice(0,10), account_code || '1000', direction === 'out' ? 'out' : 'in', cents(amount), description || null, ref_type || null, ref_id || null]);
  try { postCashBankTx(tx.lastInsertRowid); } catch (e) { console.error(e); }
  if (ref_type === 'sales_invoice' && ref_id) refreshSalesInvoiceStatus(Number(ref_id));
  if (ref_type === 'purchase_invoice' && ref_id) refreshPurchaseInvoiceStatus(Number(ref_id));
  res.redirect('/cash-bank');
});

app.post('/cash-bank/:id/match', requireAuth, async (req, res) => {
  await getDb();
  const tx = get('SELECT * FROM cash_bank_tx WHERE id=?', [req.params.id]);
  if (!tx) return res.redirect('/cash-bank');
  let { ref } = req.body; // "sales_invoice:ID" or "purchase_invoice:ID"
  if (!ref || !ref.includes(':')) return res.redirect('/cash-bank');
  const [ref_type, ref_id] = ref.split(':');
  if (!['sales_invoice','purchase_invoice'].includes(ref_type)) return res.redirect('/cash-bank');
  const oldType = tx.ref_type, oldId = tx.ref_id;
  run('UPDATE cash_bank_tx SET ref_type=?, ref_id=? WHERE id=?', [ref_type, Number(ref_id), tx.id]);
  try { repostCashBankTx(tx.id); } catch (e) { console.error(e); }
  if (oldType === 'sales_invoice' && oldId) refreshSalesInvoiceStatus(Number(oldId));
  if (oldType === 'purchase_invoice' && oldId) refreshPurchaseInvoiceStatus(Number(oldId));
  if (ref_type === 'sales_invoice') refreshSalesInvoiceStatus(Number(ref_id));
  if (ref_type === 'purchase_invoice') refreshPurchaseInvoiceStatus(Number(ref_id));
  audit(req,'cashbank_match',{tx_id:tx.id,ref_type,ref_id});
  res.redirect('/cash-bank');
});
app.post('/cash-bank/:id/unmatch', requireAuth, async (req, res) => {
  await getDb();
  const tx = get('SELECT * FROM cash_bank_tx WHERE id=?', [req.params.id]);
  if (!tx) return res.redirect('/cash-bank');
  const oldType = tx.ref_type, oldId = tx.ref_id;
  run('UPDATE cash_bank_tx SET ref_type=NULL, ref_id=NULL WHERE id=?', [tx.id]);
  try { repostCashBankTx(tx.id); } catch (e) { console.error(e); }
  if (oldType === 'sales_invoice' && oldId) refreshSalesInvoiceStatus(Number(oldId));
  if (oldType === 'purchase_invoice' && oldId) refreshPurchaseInvoiceStatus(Number(oldId));
  audit(req,'cashbank_unmatch',{tx_id:tx.id,oldType,oldId});
  res.redirect('/cash-bank');
});

// Journal
app.get('/journal', requireAuth, async (req, res) => {
  await getDb();
  const { q, from, to } = req.query;
  const where = [], params = [];
  if (q) { where.push('j.memo LIKE ?'); params.push(`%${q}%`); }
  if (from) { where.push('j.entry_date >= ?'); params.push(from); }
  if (to) { where.push('j.entry_date <= ?'); params.push(to); }
  const sql = `
    SELECT j.*, (SELECT SUM(debit_cents) FROM journal_lines WHERE journal_id=j.id) d, (SELECT SUM(credit_cents) FROM journal_lines WHERE journal_id=j.id) c
    FROM journals j` + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ` ORDER BY j.entry_date DESC, j.id DESC`;
  const rows = all(sql, params);
  const ids = rows.map(r => r.id);
  const lines = ids.length ? all(`SELECT jl.*, a.name account_name FROM journal_lines jl LEFT JOIN accounts a ON a.code=jl.account_code WHERE jl.journal_id IN (${ids.map(()=>'?').join(',')}) ORDER BY jl.journal_id DESC, jl.id`, ids) : [];
  res.render('journal', { rows, lines, filters: { q: q||'', from: from||'', to: to||'' } });
});

// Reports
function reportData(query) {
  const asOf = query.asOf || query.upTo || new Date().toISOString().slice(0,10);
  const from = query.from || (asOf.slice(0,4) + '-01-01');
  const to = query.to || asOf;
  const bs = accountBalances(asOf);
  const pl = accountBalances(to, from);
  let assets=0, liabilities=0, equity=0;
  for (const b of bs) {
    const net = (b.debit_cents||0) - (b.credit_cents||0);
    if (b.type==='asset') assets += net;
    if (b.type==='liability') liabilities += -net;
    if (b.type==='equity') equity += -net;
  }
  let income=0, expenses=0;
  for (const b of pl) {
    const net = (b.debit_cents||0) - (b.credit_cents||0);
    if (b.type==='income') income += -net;
    if (b.type==='expense') expenses += net;
  }
  const profit = income - expenses;
  // simplified: include period result in equity display so balance sheet balances in demo
  const equityWithResult = equity + profit;
  return { asOf, from, to, bs, pl, assets, liabilities, equity, equityWithResult, income, expenses, profit };
}
app.get('/reports', requireAuth, async (req, res) => {
  await getDb();
  res.render('reports', reportData(req.query));
});
app.get('/reports/export.csv', requireAuth, async (req, res) => {
  await getDb();
  const r = reportData(req.query);
  const esc = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const lines = ['sep=,', `Bilanss seisuga,${r.asOf},Kasumiaruanne periood,${r.from} - ${r.to}`];
  lines.push('Konto,Kood,Nimi,Tüüp,Deebet (EUR),Kreedit (EUR)');
  for (const b of r.bs) lines.push([b.type,b.code,b.name,b.type,eur(b.debit_cents),eur(b.credit_cents)].map(esc).join(','));
  lines.push('');
  lines.push('Näitaja,Summa (EUR)');
  lines.push([`Müügitulu (periood ${r.from}-${r.to})`,eur(Math.round(r.income))].map(esc).join(','));
  lines.push(['Kulud (periood)',eur(Math.round(r.expenses))].map(esc).join(','));
  lines.push(['Tulemus (periood)',eur(Math.round(r.profit))].map(esc).join(','));
  lines.push(['Varad (seisuga)',eur(Math.round(r.assets))].map(esc).join(','));
  lines.push(['Kohustised (seisuga)',eur(Math.round(r.liabilities))].map(esc).join(','));
  lines.push(['Omakapital + perioodi tulemus (demo)',eur(Math.round(r.equityWithResult))].map(esc).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="aruanded_${r.asOf}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n'));
});

app.get('/charts', requireAuth, async (req, res) => {
  await getDb();
  // monthly income/expense from journals (simplified)
  const rows = all(`
    SELECT substr(j.entry_date,1,7) ym, a.type, SUM(jl.credit_cents - jl.debit_cents) net
    FROM journal_lines jl JOIN journals j ON j.id=jl.journal_id JOIN accounts a ON a.code=jl.account_code
    WHERE a.type IN ('income','expense')
    GROUP BY ym, a.type ORDER BY ym
  `);
  const map = {};
  for (const r of rows) { map[r.ym] = map[r.ym] || { ym: r.ym, income: 0, expense: 0 }; if (r.type==='income') map[r.ym].income = (r.net||0)/100; if (r.type==='expense') map[r.ym].expense = (-r.net||0)/100; }
  const chartData = Object.values(map).sort((a,b)=>a.ym.localeCompare(b.ym));
  res.render('charts', { chartData });
});

// Documents
app.get('/documents', requireAuth, async (req, res) => {
  await getDb();
  const docs = all('SELECT * FROM documents ORDER BY id DESC');
  res.render('documents', { docs });
});
app.post('/documents', requireAuth, upload.single('file'), async (req, res) => {
  if (!verifyCsrf(req)) { if (req.file) try{fs.unlinkSync(req.file.path);}catch(e){} return res.status(403).send('Vigane või puuduv turvatoken (CSRF). Värskenda lehte ja proovi uuesti.'); }
  await getDb();
  if (req.file) {
    run('INSERT INTO documents(filename,original_name,mime,size_bytes,ref_type,ref_id,note) VALUES (?,?,?,?,?,?,?)',
      [req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, req.body.ref_type||null, req.body.ref_id||null, req.body.note||null]);
  }
  res.redirect('/documents');
});
app.get('/documents/:id/download', requireAuth, async (req, res) => {
  await getDb();
  const doc = get('SELECT * FROM documents WHERE id=?', [req.params.id]);
  if (!doc) return res.status(404).send('Puudub');
  res.download(path.join(UPLOAD_DIR, doc.filename), doc.original_name);
});

// Annual report prep
app.get('/annual-report', requireAuth, async (req, res) => {
  await getDb();
  const upTo = new Date().toISOString().slice(0,10);
  const bals = accountBalances(upTo);
  let income=0, expenses=0;
  for (const b of bals) { const net=(b.debit_cents||0)-(b.credit_cents||0); if(b.type==='income') income += -net; if(b.type==='expense') expenses += net; }
  res.render('annual-report', { profit: income-expenses, income, expenses, upTo });
});

function getSetting(key) { const r = get('SELECT value FROM settings WHERE key=?', [key]); return r ? r.value : ''; }
function setSetting(key, value) {
  const ex = get('SELECT key FROM settings WHERE key=?', [key]);
  if (ex) run('UPDATE settings SET value=? WHERE key=?', [value, key]);
  else run('INSERT INTO settings(key,value) VALUES (?,?)', [key, value]);
}

function audit(req, action, details) {
  try {
    const user = req && req.session && req.session.user ? req.session.user.username : null;
    const ip = req ? (req.ip || (req.connection && req.connection.remoteAddress) || null) : null;
    const det = details == null ? null : (typeof details === 'string' ? details : JSON.stringify(details)).slice(0, 1000);
    run('INSERT INTO audit_log(ts,user_name,ip,action,details) VALUES (?,?,?,?,?)', [new Date().toISOString(), user, ip, action, det]);
  } catch (e) { console.error('audit failed', e.message); }
}

function sendCsv(res, filename, header, rows) {
  const esc = v => `"${String(v ?? '').replace(/"/g,'""')}"`;
  const out = ['sep=,', header.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('\uFEFF' + out.join('\r\n'));
}

// Exports / backup
app.get('/export/db', requireAuth, async (req, res) => {
  await getDb();
  try { saveDb(); } catch(e) {}
  const name = `minuraamatupidamine-backup-${new Date().toISOString().slice(0,10)}.sqlite`;
  audit(req,'db_export',{file:name});
  res.download(DB_PATH, name);
});
app.get('/export/sales.csv', requireAuth, async (req, res) => {
  await getDb();
  const rows = all('SELECT s.number,s.issue_date,s.due_date,c.name contact,s.subtotal_cents,s.status,s.description FROM sales_invoices s LEFT JOIN contacts c ON c.id=s.contact_id ORDER BY s.issue_date,s.id');
  sendCsv(res, 'myygiarved.csv', ['Arve nr','Kuupäev','Tähtaeg','Klient','Summa EUR','Staatus','Kirjeldus'], rows.map(r=>[r.number,r.issue_date,r.due_date,r.contact,eur(r.subtotal_cents),r.status,r.description]));
});
app.get('/export/purchases.csv', requireAuth, async (req, res) => {
  await getDb();
  const rows = all('SELECT p.number,p.issue_date,p.due_date,c.name contact,p.total_cents,p.status,p.description FROM purchase_invoices p LEFT JOIN contacts c ON c.id=p.contact_id ORDER BY p.issue_date,p.id');
  sendCsv(res, 'ostuarved.csv', ['Arve nr','Kuupäev','Tähtaeg','Tarnija','Summa EUR','Staatus','Kirjeldus'], rows.map(r=>[r.number||r.id,r.issue_date,r.due_date,r.contact,eur(r.total_cents),r.status,r.description]));
});
app.get('/export/cash-bank.csv', requireAuth, async (req, res) => {
  await getDb();
  const rows = all('SELECT tx_date,account_code,direction,amount_cents,description,ref_type,ref_id FROM cash_bank_tx ORDER BY tx_date,id');
  sendCsv(res, 'pangakassa.csv', ['Kuupäev','Konto','Suund','Summa EUR','Selgitus','Seose tüüp','Seose ID'], rows.map(r=>[r.tx_date,r.account_code,r.direction,eur(r.amount_cents),r.description,r.ref_type,r.ref_id]));
});
app.get('/export/journal.csv', requireAuth, async (req, res) => {
  await getDb();
  const rows = all('SELECT j.id,j.entry_date,j.memo,j.source_type,j.source_id,jl.account_code,a.name account_name,jl.debit_cents,jl.credit_cents FROM journal_lines jl JOIN journals j ON j.id=jl.journal_id LEFT JOIN accounts a ON a.code=jl.account_code ORDER BY j.entry_date,j.id,jl.id');
  sendCsv(res, 'zhurnaal.csv', ['Kirje ID','Kuupäev','Memo','Allikas','Allika ID','Konto','Konto nimi','Deebet EUR','Kreedit EUR'], rows.map(r=>[r.id,r.entry_date,r.memo,r.source_type,r.source_id,r.account_code,r.account_name,eur(r.debit_cents),eur(r.credit_cents)]));
});

// Integrations / Nutifix arvegeneraator
app.get('/integrations', requireAuth, async (req, res) => {
  await getDb();
  res.render('integrations', { arvegenPath: getSetting('nutifix_arvegen_path'), result: null, error: null });
});
app.post('/integrations', requireAuth, async (req, res) => {
  await getDb();
  setSetting('nutifix_arvegen_path', (req.body.nutifix_arvegen_path || '').trim());
  res.redirect('/integrations');
});
app.post('/import/nutifix', requireAuth, async (req, res) => {
  await getDb();
  const folder = (req.body.folder || getSetting('nutifix_arvegen_path') || '').trim();
  const csvPath = path.join(folder, 'nutifix_arved_logi.csv');
  if (!folder || !fs.existsSync(csvPath)) {
    return res.render('integrations', { arvegenPath: folder, result: null, error: `Ei leia faili: ${csvPath}` });
  }
  try {
    const result = importNutifixLog(csvPath);
    setSetting('nutifix_arvegen_path', folder);
    res.render('integrations', { arvegenPath: folder, result, error: null });
  } catch (e) {
    res.render('integrations', { arvegenPath: folder, result: null, error: e.message });
  }
});

app.post('/import/bank-csv', requireAuth, upload.single('file'), async (req, res) => {
  await getDb();
  const rows = all('SELECT * FROM cash_bank_tx ORDER BY tx_date DESC, id DESC');
  const sales = all('SELECT id, number, subtotal_cents FROM sales_invoices ORDER BY issue_date DESC, id DESC');
  const purchases = all('SELECT id, number, total_cents FROM purchase_invoices ORDER BY id DESC');
  const base = { rows, sales, purchases, filters: { direction:'', ref_type:'', from:'', to:'' }, bankResult: null, bankError: null, suggestions: cashBankMatchSuggestions() };
  if (!verifyCsrf(req)) { if (req.file) try{fs.unlinkSync(req.file.path);}catch(e){} return res.status(403).send('Vigane või puuduv turvatoken (CSRF). Värskenda lehte ja proovi uuesti.'); }
  if (!req.file) return res.render('cash-bank', { ...base, bankError: 'Vali CSV fail.' });
  try {
    const result = importBankCsv(req.file.path, { account_code: req.body.account_code || '1000', autoPost: req.body.auto_post === '1' });
    try { fs.unlinkSync(req.file.path); } catch(e) {}
    const rows2 = all('SELECT * FROM cash_bank_tx ORDER BY tx_date DESC, id DESC');
    res.render('cash-bank', { ...base, rows: rows2, bankResult: result, suggestions: cashBankMatchSuggestions() });
  } catch (e) {
    try { fs.unlinkSync(req.file.path); } catch(er) {}
    res.render('cash-bank', { ...base, bankError: e.message });
  }
});

function auditFilters(query) {
  const { q, user, from, to } = query || {};
  const where = [], params = [];
  if (q) { where.push('action LIKE ?'); params.push(`%${q}%`); }
  if (user) { where.push('user_name LIKE ?'); params.push(`%${user}%`); }
  if (from) { where.push('ts >= ?'); params.push(from + 'T00:00:00'); }
  if (to) { where.push('ts <= ?'); params.push(to + 'T23:59:59'); }
  return { where, params, filters: { q: q||'', user: user||'', from: from||'', to: to||'' } };
}
app.get('/audit-log', requireAuth, async (req, res) => {
  await getDb();
  const { where, params, filters } = auditFilters(req.query);
  const sql = 'SELECT * FROM audit_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT 500';
  const rows = all(sql, params);
  res.render('audit-log', { rows, filters });
});
app.get('/audit-log/export.csv', requireAuth, async (req, res) => {
  await getDb();
  const { where, params } = auditFilters(req.query);
  const sql = 'SELECT * FROM audit_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT 5000';
  const rows = all(sql, params);
  sendCsv(res, 'audit-log.csv', ['Aeg','Kasutaja','IP','Tegevus','Detailid'], rows.map(r=>[r.ts,r.user_name,r.ip,r.action,r.details]));
});

// Account / password
app.get('/account', requireAuth, async (req, res) => {
  await getDb();
  const account = get('SELECT id,username,display_name FROM users WHERE id=?', [req.session.userId]);
  if (!account) return res.redirect('/logout');
  res.render('account', { account, pwError: null, pwOk: null });
});
app.post('/account/profile', requireAuth, async (req, res) => {
  await getDb();
  const display_name = String(req.body.display_name || '').trim().slice(0, 100) || 'Kasutaja';
  run('UPDATE users SET display_name=? WHERE id=?', [display_name, req.session.userId]);
  req.session.user.display_name = display_name;
  audit(req, 'profile_update', { display_name });
  res.redirect('/account');
});
app.post('/account/password', requireAuth, async (req, res) => {
  await getDb();
  const account = get('SELECT id,username,display_name,password_hash FROM users WHERE id=?', [req.session.userId]);
  if (!account) return res.redirect('/logout');
  const { current_password, new_password, confirm_password } = req.body;
  const renderErr = (pwError) => res.status(400).render('account', { account, pwError, pwOk: null });
  if (!bcrypt.compareSync(String(current_password||''), account.password_hash)) return renderErr('Praegune parool on vale.');
  if (!new_password || String(new_password).length < 10) return renderErr('Uus parool peab olema vähemalt 10 märki.');
  if (new_password !== confirm_password) return renderErr('Uue parooli kinnitus ei klapi.');
  if (bcrypt.compareSync(String(new_password), account.password_hash)) return renderErr('Uus parool peab erinema praegusest.');
  const hash = bcrypt.hashSync(String(new_password), 12);
  run('UPDATE users SET password_hash=? WHERE id=?', [hash, req.session.userId]);
  audit(req, 'password_change', {});
  res.render('account', { account: { username: account.username, display_name: account.display_name }, pwError: null, pwOk: 'Parool muudetud.' });
});

async function start() {
  await getDb();
  try { run('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)'); } catch(e) {}
  try { run('CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, user_name TEXT, ip TEXT, action TEXT, details TEXT)'); } catch(e) {}
  if (usingDevSecret) console.warn('HOIATUS: SESSION_SECRET kasutab vaikev??rtust v?i puudub. Sea .env failis tugev saladus.');
  if (process.env.NODE_ENV === 'production' && !process.env.TRUST_PROXY) console.warn('HOIATUS: NODE_ENV=production, kuid TRUST_PROXY puudub. Reverse proxy taga sea TRUST_PROXY=1.');

  const HOST = process.env.HOST || '127.0.0.1';
  const server = app.listen(PORT, HOST, () => console.log(`${process.env.APP_NAME || 'MinuRaamatupidamine'} kuulab: http://${HOST}:${PORT}`));

  const shutdown = (signal) => {
    console.log(`Sulgemine (${signal})...`);
    try { saveDb(); } catch (e) { console.error('saveDb viga sulgemisel:', e.message); }
    try { closeDb(); } catch (e) {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}
start().catch(e => { console.error(e); process.exit(1); });
