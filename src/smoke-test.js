/**
 * Smoke tests (demo). Runs against a TEMP COPY of the SQLite DB.
 * Usage: node src/smoke-test.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const srcDb = path.join(__dirname, '..', 'data', 'minuraamatupidamine.sqlite');
if (!fs.existsSync(srcDb)) { console.error('SKIP: DB not found at', srcDb); process.exit(1); }
const tmpDb = path.join(os.tmpdir(), `mr-smoke-${Date.now()}.sqlite`);
fs.copyFileSync(srcDb, tmpDb);
process.env.MR_DB_PATH = tmpDb;

let failed = 0;
function ok(name, cond, detail) {
  if (cond) console.log('PASS', name);
  else { console.log('FAIL', name, detail || ''); failed++; }
}

(async () => {
  const { getDb, all, get, run, closeDb } = require('./db');
  const acc = require('./accounting');
  await getDb();

  ok('eurFmt comma', acc.eurFmt(73346) === '733,46', acc.eurFmt(73346));
  ok('eur dot', acc.eur(73346) === '733.46', acc.eur(73346));

  const invs = all('SELECT * FROM sales_invoices ORDER BY number');
  ok('4 sales invoices present (current demo state)', invs.length === 4, invs.length);
  const total = invs.reduce((s, i) => s + (i.subtotal_cents||0), 0);
  ok('sales total 73346 cents', total === 73346, total);

  const journals = all('SELECT j.id, (SELECT SUM(debit_cents) FROM journal_lines WHERE journal_id=j.id) d, (SELECT SUM(credit_cents) FROM journal_lines WHERE journal_id=j.id) c FROM journals j');
  ok('all journals balanced', journals.every(j => j.d === j.c), journals.filter(j => j.d !== j.c));

  // cancellation guard: create synthetic paid scenario on temp copy
  run("INSERT INTO contacts(name,type) VALUES ('__smoke__','customer')");
  const cid = get("SELECT id FROM contacts WHERE name='__smoke__'").id;
  const inv = run("INSERT INTO sales_invoices(number,contact_id,issue_date,subtotal_cents,status) VALUES ('SMOKE-1',?,date('now'),1000,'sent')", [cid]);
  run('INSERT INTO sales_invoice_lines(invoice_id,description,qty,unit_price_cents,line_total_cents) VALUES (?,?,?,?,?)', [inv.lastInsertRowid,'x',1,1000,1000]);
  acc.postSalesInvoice(inv.lastInsertRowid);
  const tx = run("INSERT INTO cash_bank_tx(tx_date,account_code,direction,amount_cents,description,ref_type,ref_id) VALUES (date('now'),'1000','in',1000,'smoke','sales_invoice',?)", [inv.lastInsertRowid]);
  acc.postCashBankTx(tx.lastInsertRowid);
  let threw = false;
  try { acc.postSalesInvoiceCancellation(inv.lastInsertRowid); } catch(e) { threw = true; }
  ok('cancel blocked when paid', threw === true, threw);

  // unlinked cancel allowed
  const inv2 = run("INSERT INTO sales_invoices(number,contact_id,issue_date,subtotal_cents,status) VALUES ('SMOKE-2',?,date('now'),500,'sent')", [cid]);
  run('INSERT INTO sales_invoice_lines(invoice_id,description,qty,unit_price_cents,line_total_cents) VALUES (?,?,?,?,?)', [inv2.lastInsertRowid,'x',1,500,500]);
  acc.postSalesInvoice(inv2.lastInsertRowid);
  acc.postSalesInvoiceCancellation(inv2.lastInsertRowid);
  const storno = get('SELECT id FROM journals WHERE source_type=? AND source_id=?', ['sales_invoice_cancel', inv2.lastInsertRowid]);
  ok('storno journal created', !!storno, storno);
  const sb = get('SELECT SUM(debit_cents) d,SUM(credit_cents) c FROM journal_lines WHERE journal_id=?', [storno.id]);
  ok('storno balanced', sb.d === 500 && sb.c === 500, sb);

  closeDb();
  try { fs.unlinkSync(tmpDb); } catch(e) {}
  console.log(failed ? `\n${failed} FAILED` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); try{fs.unlinkSync(tmpDb);}catch(_){} process.exit(1); });
