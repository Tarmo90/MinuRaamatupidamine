const { run, get, all } = require('./db');

function cents(eur) {
  return Math.round(Number(eur || 0) * 100);
}
function eur(centsVal) {
  return (Number(centsVal || 0) / 100).toFixed(2);
}
function eurFmt(centsVal) {
  return eur(centsVal).replace('.', ',');
}

function postJournal({ entryDate, memo, sourceType, sourceId, lines }) {
  let d = 0, c = 0;
  for (const l of lines) { d += l.debit_cents || 0; c += l.credit_cents || 0; }
  if (d !== c) throw new Error(`Žurnaal ei ole tasakaalus: deebet ${d} != kreedit ${c} (senti).`);
  const j = run('INSERT INTO journals(entry_date,memo,source_type,source_id) VALUES (?,?,?,?)', [entryDate, memo, sourceType || null, sourceId || null]);
  for (const l of lines) {
    run('INSERT INTO journal_lines(journal_id,account_code,debit_cents,credit_cents) VALUES (?,?,?,?)', [j.lastInsertRowid, l.account_code, l.debit_cents || 0, l.credit_cents || 0]);
  }
  return j.lastInsertRowid;
}

function postSalesInvoice(invoiceId) {
  const inv = get('SELECT * FROM sales_invoices WHERE id=?', [invoiceId]);
  if (!inv || inv.subtotal_cents <= 0) return null;
  const exists = get('SELECT id FROM journals WHERE source_type=? AND source_id=?', ['sales_invoice', invoiceId]);
  if (exists) return exists.id;
  return postJournal({
    entryDate: inv.issue_date,
    memo: `Müügiarve ${inv.number}`,
    sourceType: 'sales_invoice',
    sourceId: invoiceId,
    lines: [
      { account_code: '1200', debit_cents: inv.subtotal_cents, credit_cents: 0 },
      { account_code: '4000', debit_cents: 0, credit_cents: inv.subtotal_cents }
    ]
  });
}

function postSalesInvoiceCancellation(invoiceId) {
  const inv = get('SELECT * FROM sales_invoices WHERE id=?', [invoiceId]);
  if (!inv || inv.subtotal_cents <= 0) return null;
  const exists = get('SELECT id FROM journals WHERE source_type=? AND source_id=?', ['sales_invoice_cancel', invoiceId]);
  if (exists) return exists.id;
  const paid = get("SELECT COALESCE(SUM(amount_cents),0) s FROM cash_bank_tx WHERE direction='in' AND ref_type='sales_invoice' AND ref_id=?", [invoiceId]);
  if (paid && paid.s > 0) throw new Error('Arvel on laekumisi; tühistamine nõuab enne laekumiste käsitlemist (demo piirang).');
  return postJournal({
    entryDate: new Date().toISOString().slice(0,10),
    memo: `Tühistamine: müügiarve ${inv.number}`,
    sourceType: 'sales_invoice_cancel',
    sourceId: invoiceId,
    lines: [
      { account_code: '4000', debit_cents: inv.subtotal_cents, credit_cents: 0 },
      { account_code: '1200', debit_cents: 0, credit_cents: inv.subtotal_cents }
    ]
  });
}

function postPurchaseInvoice(invoiceId) {
  const inv = get('SELECT * FROM purchase_invoices WHERE id=?', [invoiceId]);
  if (!inv || inv.total_cents <= 0) return null;
  const exists = get('SELECT id FROM journals WHERE source_type=? AND source_id=?', ['purchase_invoice', invoiceId]);
  if (exists) return exists.id;
  return postJournal({
    entryDate: inv.issue_date,
    memo: `Ostuarve ${inv.number || inv.id}`,
    sourceType: 'purchase_invoice',
    sourceId: invoiceId,
    lines: [
      { account_code: '5000', debit_cents: inv.total_cents, credit_cents: 0 },
      { account_code: '2000', debit_cents: 0, credit_cents: inv.total_cents }
    ]
  });
}

function postPurchaseInvoiceCancellation(invoiceId) {
  const inv = get('SELECT * FROM purchase_invoices WHERE id=?', [invoiceId]);
  if (!inv || inv.total_cents <= 0) return null;
  const exists = get('SELECT id FROM journals WHERE source_type=? AND source_id=?', ['purchase_invoice_cancel', invoiceId]);
  if (exists) return exists.id;
  const paid = get("SELECT COALESCE(SUM(amount_cents),0) s FROM cash_bank_tx WHERE direction='out' AND ref_type='purchase_invoice' AND ref_id=?", [invoiceId]);
  if (paid && paid.s > 0) throw new Error('Ostuarvel on makseid; tühistamine nõuab enne maksete käsitlemist (demo piirang).');
  return postJournal({
    entryDate: new Date().toISOString().slice(0,10),
    memo: `Tühistamine: ostuarve ${inv.number || inv.id}`,
    sourceType: 'purchase_invoice_cancel',
    sourceId: invoiceId,
    lines: [
      { account_code: '2000', debit_cents: inv.total_cents, credit_cents: 0 },
      { account_code: '5000', debit_cents: 0, credit_cents: inv.total_cents }
    ]
  });
}

function cashBankLines(tx) {
  const cashAcc = tx.account_code || '1000';
  if (tx.direction === 'in') {
    if (tx.ref_type === 'sales_invoice' && tx.ref_id) {
      return [
        { account_code: cashAcc, debit_cents: tx.amount_cents, credit_cents: 0 },
        { account_code: '1200', debit_cents: 0, credit_cents: tx.amount_cents }
      ];
    }
    return [
      { account_code: cashAcc, debit_cents: tx.amount_cents, credit_cents: 0 },
      { account_code: '4000', debit_cents: 0, credit_cents: tx.amount_cents }
    ];
  }
  if (tx.ref_type === 'purchase_invoice' && tx.ref_id) {
    return [
      { account_code: '2000', debit_cents: tx.amount_cents, credit_cents: 0 },
      { account_code: cashAcc, debit_cents: 0, credit_cents: tx.amount_cents }
    ];
  }
  return [
    { account_code: '5100', debit_cents: tx.amount_cents, credit_cents: 0 },
    { account_code: cashAcc, debit_cents: 0, credit_cents: tx.amount_cents }
  ];
}

function postCashBankTx(txId) {
  const tx = get('SELECT * FROM cash_bank_tx WHERE id=?', [txId]);
  if (!tx) return null;
  const exists = get('SELECT id FROM journals WHERE source_type=? AND source_id=?', ['cash_bank', txId]);
  if (exists) return exists.id;
  return postJournal({ entryDate: tx.tx_date, memo: tx.description || `Panga/kassa tehing ${tx.id}`, sourceType: 'cash_bank', sourceId: txId, lines: cashBankLines(tx) });
}

function repostCashBankTx(txId) {
  const tx = get('SELECT * FROM cash_bank_tx WHERE id=?', [txId]);
  if (!tx) return null;
  let journal = get('SELECT id FROM journals WHERE source_type=? AND source_id=?', ['cash_bank', txId]);
  if (!journal) return postCashBankTx(txId);
  run('DELETE FROM journal_lines WHERE journal_id=?', [journal.id]);
  const lines = cashBankLines(tx);
  let d = 0, c = 0;
  for (const l of lines) { d += l.debit_cents||0; c += l.credit_cents||0; }
  if (d !== c) throw new Error(`Žurnaal ei ole tasakaalus: deebet ${d} != kreedit ${c}.`);
  run('UPDATE journals SET entry_date=?, memo=? WHERE id=?', [tx.tx_date, tx.description || `Panga/kassa tehing ${tx.id} (sobitatud)`, journal.id]);
  for (const l of lines) run('INSERT INTO journal_lines(journal_id,account_code,debit_cents,credit_cents) VALUES (?,?,?,?)', [journal.id, l.account_code, l.debit_cents||0, l.credit_cents||0]);
  return journal.id;
}

function accountBalances(upToDate, fromDate) {
  const where = [];
  const params = [];
  if (fromDate) { where.push('j.entry_date >= ?'); params.push(fromDate); }
  if (upToDate) { where.push('j.entry_date <= ?'); params.push(upToDate); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  return all(`
    SELECT a.code, a.name, a.type,
      COALESCE(SUM(jl.debit_cents),0) AS debit_cents,
      COALESCE(SUM(jl.credit_cents),0) AS credit_cents
    FROM accounts a
    LEFT JOIN journal_lines jl ON jl.account_code = a.code
    LEFT JOIN journals j ON j.id = jl.journal_id ${whereSql}
    GROUP BY a.code, a.name, a.type
    ORDER BY a.code
  `, params);
}

module.exports = { cents, eur, eurFmt, postJournal, postSalesInvoice, postSalesInvoiceCancellation, postPurchaseInvoice, postPurchaseInvoiceCancellation, postCashBankTx, repostCashBankTx, accountBalances };
