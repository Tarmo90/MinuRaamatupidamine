const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.MR_DB_PATH ? path.resolve(process.env.MR_DB_PATH) : path.join(DATA_DIR, 'minuraamatupidamine.sqlite');
let SQL = null;
let db = null;

async function getDb() {
  if (db) return db;
  if (!SQL) SQL = await initSqlJs();
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(DB_PATH)) {
    const buf = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }
  db.run('PRAGMA foreign_keys = ON;');
  return db;
}

function saveDb() {
  if (!db) return;
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function closeDb() {
  if (db) { try { db.close(); } catch(e) {} db = null; }
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function get(sql, params = []) {
  const rows = all(sql, params);
  return rows[0] || null;
}

function run(sql, params = []) {
  db.run(sql, params);
  saveDb();
  const idRow = get('SELECT last_insert_rowid() AS id');
  return { lastInsertRowid: idRow ? idRow.id : null };
}

module.exports = { getDb, saveDb, closeDb, all, get, run, DB_PATH };
