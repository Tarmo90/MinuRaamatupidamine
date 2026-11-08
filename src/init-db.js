require('dotenv').config();
const bcrypt = require('bcryptjs');
const { getDb, run, get, all } = require('./db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('asset','liability','equity','income','expense')),
  is_system INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  reg_code TEXT,
  type TEXT NOT NULL CHECK(type IN ('customer','supplier')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sales_invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL,
  contact_id INTEGER,
  issue_date TEXT NOT NULL,
  due_date TEXT,
  description TEXT,
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','paid','partial','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(contact_id) REFERENCES contacts(id)
);
CREATE TABLE IF NOT EXISTS sales_invoice_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL,
  description TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  line_total_cents INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY(invoice_id) REFERENCES sales_invoices(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS purchase_invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT,
  contact_id INTEGER,
  issue_date TEXT NOT NULL,
  due_date TEXT,
  description TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received','approved','paid','partial','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(contact_id) REFERENCES contacts(id)
);
CREATE TABLE IF NOT EXISTS cash_bank_tx (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_date TEXT NOT NULL,
  account_code TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('in','out')),
  amount_cents INTEGER NOT NULL,
  description TEXT,
  ref_type TEXT,
  ref_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS journals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_date TEXT NOT NULL,
  memo TEXT,
  source_type TEXT,
  source_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS journal_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  journal_id INTEGER NOT NULL,
  account_code TEXT NOT NULL,
  debit_cents INTEGER NOT NULL DEFAULT 0,
  credit_cents INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY(journal_id) REFERENCES journals(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT,
  size_bytes INTEGER,
  ref_type TEXT,
  ref_id INTEGER,
  note TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
`;

const DEFAULT_ACCOUNTS = [
  ['1000','Arvelduskonto (pank)','asset'],
  ['1001','Kassa','asset'],
  ['1200','Ostjatelt laekumata arved','asset'],
  ['2000','Tarnijatele tasumata arved','liability'],
  ['3000','Omakapital (lihtsustatud)','equity'],
  ['4000','Müügitulu (teenus)','income'],
  ['5000','Teenuste/kaubade ostukulu','expense'],
  ['5100','Üldkulud (demo)','expense']
];

async function main() {
  const db = await getDb();
  db.exec(SCHEMA);
  for (const [code, name, type] of DEFAULT_ACCOUNTS) {
    const ex = get('SELECT id FROM accounts WHERE code = ?', [code]);
    if (!ex) run('INSERT INTO accounts(code,name,type,is_system) VALUES (?,?,?,1)', [code, name, type]);
  }
  const username = process.env.BOOTSTRAP_USER || 'admin';
  const password = process.env.BOOTSTRAP_PASSWORD || 'muuda-see-parool';
  const display = process.env.BOOTSTRAP_NAME || 'Demo Kasutaja';
  const user = get('SELECT id FROM users WHERE username = ?', [username]);
  if (!user) {
    const hash = bcrypt.hashSync(password, 12);
    run('INSERT INTO users(username,password_hash,display_name) VALUES (?,?,?)', [username, hash, display]);
    console.log('Loodud demo kasutaja:', username);
  } else {
    console.log('Kasutaja juba olemas:', username);
  }
  console.log('DB valmis:', require('./db').DB_PATH);
}
main().catch(e => { console.error(e); process.exit(1); });
