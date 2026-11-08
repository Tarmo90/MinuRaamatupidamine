const fs = require('fs');
const { get, run } = require('./db');
const { postCashBankTx } = require('./accounting');

function decodeText(buf) {
  let s = buf.toString('utf8');
  if (s.includes('\uFFFD')) s = buf.toString('latin1');
  return s.replace(/^\uFEFF/, '');
}

function detectDelimiter(text) {
  const first = (text.split(/\r?\n/).find(l => l.trim()) || '');
  const counts = { ';': (first.match(/;/g)||[]).length, ',': (first.match(/,/g)||[]).length, '\t': (first.match(/\t/g)||[]).length };
  let best = ';', max = -1;
  for (const [d,c] of Object.entries(counts)) if (c > max) { max = c; best = d; }
  return max > 0 ? best : ';';
}

function parseCsv(text, delim) {
  const lines = text.split(/\r?\n/).filter(l => l.trim().length);
  return lines.map(line => {
    const out = []; let cur = ''; let q = false;
    for (let i=0;i<line.length;i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i+1] === '"') { cur+='"'; i++; } else q = !q; }
      else if (ch === delim && !q) { out.push(cur); cur=''; }
      else cur += ch;
    }
    out.push(cur); return out.map(c => c.trim());
  });
}

function normKey(k) { return String(k||'').toLowerCase().replace(/[^a-z0-9\u00e4\u00f6\u00fc\u00f5]/g,''); }
function findCol(header, candidates) {
  const hs = header.map(h => ({ raw: h, n: normKey(h) }));
  for (const c of candidates) {
    const nc = normKey(c);
    const f = hs.find(h => h.n === nc || h.n.includes(nc) || nc.includes(h.n));
    if (f) return header.indexOf(f.raw);
  }
  return -1;
}

function parseAmount(raw) {
  if (raw == null || raw === '') return NaN;
  let s = String(raw).replace(/\s/g, '').replace(/\u00A0/g, '');
  // handle 1.234,56 and 1,234.56
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
function parseDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  let m = s.match(/^(\d{2})[.\/-](\d{2})[.\/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})[.\/-](\d{2})[.\/-](\d{2})$/);
  if (m) { const y = Number(m[3]); return `${y > 70 ? '19' : '20'}${m[3]}-${m[2]}-${m[1]}`; }
  return null;
}

function importBankCsv(filePath, options = {}) {
  const buf = fs.readFileSync(filePath);
  const text = decodeText(buf);
  const delim = detectDelimiter(text);
  const rows = parseCsv(text, delim);
  const result = { total: 0, imported: 0, duplicates: 0, posted: 0, errors: [], delimiter: delim };
  if (rows.length < 2) { result.errors.push('CSV on tühi või puudub päis.'); return result; }
  const header = rows[0];
  const iDate = findCol(header, ['kuupäev','kuupaev','date','maksekuupäev','tehingukuupäev','valuutadate','kp']);
  const iAmt = findCol(header, ['summa','amount','arvestatud summa','kanne']);
  const iDesc = findCol(header, ['selgitus','kirjeldus','description','memo','tehingu selgitus','detailid','saaja/maksja nimi','saaja','maksja']);
  const iDebit = findCol(header, ['deebet','debit','väljaminek','kulutused']);
  const iCredit = findCol(header, ['kreedit','credit','laekumine','sisseminek']);
  const iDir = findCol(header, ['deebet/kreedit','d/c','tüüp','type','suund']);
  if (iDate < 0 || (iAmt < 0 && (iDebit < 0 || iCredit < 0))) {
    result.errors.push(`Ei tuvastanud veerge (leitud eraldaja "${delim}"). Vaja kuupäeva ja summa/deebet+kreedit veerge. Päis: ${header.join(' | ')}`);
    return result;
  }
  const account = options.account_code || '1000';
  const autoPost = options.autoPost !== false;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every(c => !c)) continue;
    result.total++;
    try {
      const txDate = parseDate(row[iDate]);
      if (!txDate) { result.errors.push(`Rida ${r+1}: vigane kuupäev "${row[iDate]}".`); continue; }
      let amount = NaN, direction = 'in';
      if (iAmt >= 0) {
        amount = parseAmount(row[iAmt]);
        if (Number.isFinite(amount)) { direction = amount < 0 ? 'out' : 'in'; amount = Math.abs(amount); }
      }
      if (!Number.isFinite(amount) || amount === 0) {
        const deb = iDebit >= 0 ? parseAmount(row[iDebit]) : NaN;
        const cred = iCredit >= 0 ? parseAmount(row[iCredit]) : NaN;
        if (Number.isFinite(deb) && deb > 0) { amount = deb; direction = 'out'; }
        else if (Number.isFinite(cred) && cred > 0) { amount = cred; direction = 'in'; }
      }
      if (iDir >= 0) {
        const dv = normKey(row[iDir]);
        if (dv.startsWith('d') || dv.includes('deeb') || dv.includes('välj') || dv.includes('out')) direction = 'out';
        if (dv.startsWith('c') || dv.startsWith('k') || dv.includes('kreed') || dv.includes('laek') || dv.includes('in')) direction = 'in';
      }
      if (!Number.isFinite(amount) || amount <= 0) { result.errors.push(`Rida ${r+1}: puudub/vigane summa.`); continue; }
      const amountC = Math.round(amount * 100);
      const desc = (iDesc >= 0 ? row[iDesc] : '') || `Pangaimport ${txDate}`;
      const dup = get('SELECT id FROM cash_bank_tx WHERE tx_date=? AND amount_cents=? AND direction=? AND COALESCE(description,"")=?', [txDate, amountC, direction, desc]);
      if (dup) { result.duplicates++; continue; }
      const tx = run('INSERT INTO cash_bank_tx(tx_date,account_code,direction,amount_cents,description,ref_type,ref_id) VALUES (?,?,?,?,?,?,?)',
        [txDate, account, direction, amountC, desc.slice(0, 500), null, null]);
      result.imported++;
      if (autoPost) { try { postCashBankTx(tx.lastInsertRowid); result.posted++; } catch(e) { result.errors.push(`Kirjend rida ${r+1}: ${e.message}`); } }
    } catch (e) { result.errors.push(`Rida ${r+1}: ${e.message}`); }
  }
  return result;
}

module.exports = { importBankCsv };