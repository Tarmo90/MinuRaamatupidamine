const fs = require('fs');
const path = require('path');
const { get, run, all } = require('./db');
const { postSalesInvoice } = require('./accounting');

function decodeText(buf) {
  // Try UTF-8 first; if it contains replacement chars or typical mojibake markers for this CSV, fallback to latin1/cp1252-ish.
  let s = buf.toString('utf8');
  if (s.includes('�') || s.includes('Kuup�ev') || s.includes('Makset�htaeg')) {
    s = buf.toString('latin1');
  }
  return s.replace(/^\uFEFF/, '');
}

function parseAmount(raw) {
  if (raw == null) return 0;
  const s = String(raw).replace(/\s/g, '').replace(/\u00A0/g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
function toCents(eurVal) { return Math.round(parseAmount(eurVal) * 100); }
function parseDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  let m = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/); // dd.mm.yyyy
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return s;
  return s;
}

function parseSemicolonCsv(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim().length);
  if (!lines.length) return [];
  // Simple CSV with ';' and quotes; Nutifix uses quotes around Kirjed.
  const rows = lines.map(line => {
    const out = []; let cur = ''; let q = false;
    for (let i=0;i<line.length;i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i+1] === '"') { cur+='"'; i++; } else q = !q; }
      else if (ch === ';' && !q) { out.push(cur); cur=''; }
      else cur += ch;
    }
    out.push(cur); return out;
  });
  const header = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => { const o={}; header.forEach((h,i)=>o[h]=r[i]!=null?r[i].trim():''); return o; });
}

function normKey(k) { return String(k||'').toLowerCase().replace(/[^a-z0-9]/g,''); }
function pick(obj, candidates) {
  const entries = Object.entries(obj);
  for (const c of candidates) {
    const nc = normKey(c);
    for (const [k,v] of entries) if (normKey(k).includes(nc) || nc.includes(normKey(k))) return v;
  }
  return '';
}

function ensureContact(name, regcode, type='customer') {
  if (!name) return null;
  let c = get('SELECT id FROM contacts WHERE name = ? AND type = ?', [name, type]);
  if (c) return c.id;
  if (regcode) c = get('SELECT id FROM contacts WHERE reg_code = ? AND type = ?', [regcode, type]);
  if (c) return c.id;
  const r = run('INSERT INTO contacts(name,reg_code,type) VALUES (?,?,?)', [name, regcode || null, type]);
  return r.lastInsertRowid;
}

function importNutifixLog(filePath, options = {}) {
  const buf = fs.readFileSync(filePath);
  const text = decodeText(buf);
  const rows = parseSemicolonCsv(text);
  const result = { total: rows.length, imported: 0, duplicates: 0, errors: [], details: [] };
  const baseDir = path.dirname(filePath);
  for (const row of rows) {
    try {
      const number = pick(row, ['Arve nr','arvenr','number']);
      if (!number) { result.errors.push('Rida ilma arve numbrita jäeti vahele'); continue; }
      if (get('SELECT id FROM sales_invoices WHERE number = ?', [number])) { result.duplicates++; result.details.push({number, status:'duplikaat'}); continue; }
      const client = pick(row, ['Klient','client','nimi']);
      const reg = pick(row, ['reg','isikukood','registrikood']);
      const issue = parseDate(pick(row, ['Kuupäev','Kuupaev','kuup']));
      const due = parseDate(pick(row, ['Maksetähtaeg','Maksetahtaeg','tähtaeg']));
      const total = toCents(pick(row, ['Summa kokku','kokku','total']));
      const lines = pick(row, ['Kirjed','read','lines']);
      const pdf = pick(row, ['PDF fail','pdf']);
      const contactId = ensureContact(client, reg, 'customer');
      const inv = run('INSERT INTO sales_invoices(number,contact_id,issue_date,due_date,description,subtotal_cents,status) VALUES (?,?,?,?,?,?,?)',
        [number, contactId, issue || new Date().toISOString().slice(0,10), due, lines || null, total, 'sent']);
      run('INSERT INTO sales_invoice_lines(invoice_id,description,qty,unit_price_cents,line_total_cents) VALUES (?,?,?,?,?)',
        [inv.lastInsertRowid, lines || 'Imporditud arve', 1, total, total]);
      try { postSalesInvoice(inv.lastInsertRowid); } catch(e) { /* demo */ }
      if (pdf) {
        const pdfPath = path.join(baseDir, pdf);
        if (fs.existsSync(pdfPath)) {
          try {
            const uploadsDir = path.join(__dirname, '..', 'uploads');
            if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
            const stored = Date.now() + '-' + Math.random().toString(36).slice(2) + path.extname(pdf);
            fs.copyFileSync(pdfPath, path.join(uploadsDir, stored));
            const st = fs.statSync(path.join(uploadsDir, stored));
            run('INSERT INTO documents(filename,original_name,mime,size_bytes,ref_type,ref_id,note) VALUES (?,?,?,?,?,?,?)',
              [stored, pdf, 'application/pdf', st.size, 'sales_invoice', inv.lastInsertRowid, `Imporditud arvegeneraatorist: ${pdfPath}`]);
          } catch(e) { result.errors.push(`PDF kopeerimine ebaõnnestus (${number}): ${e.message}`); }
        }
      }
      result.imported++; result.details.push({number, status:'imporditud'});
    } catch (e) {
      result.errors.push(e.message);
    }
  }
  return result;
}

module.exports = { importNutifixLog };
