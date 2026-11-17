'use strict';

/**
 * Tiny JSON file store. Data lives in backend/data/db.json.
 * Writes are atomic (write to .tmp, then rename) so a crash cannot
 * leave a half-written database behind.
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

let cache = null;

function emptyDb() {
  return {
    users: [],
    sessions: {},
    progress: {},
    meta: { createdAt: new Date().toISOString(), version: 1 }
  };
}

function normalize(db) {
  const base = emptyDb();
  const safe = db && typeof db === 'object' ? db : {};
  return {
    ...base,
    ...safe,
    users: Array.isArray(safe.users) ? safe.users : [],
    sessions: safe.sessions && typeof safe.sessions === 'object' ? safe.sessions : {},
    progress: safe.progress && typeof safe.progress === 'object' ? safe.progress : {},
    meta: safe.meta && typeof safe.meta === 'object' ? { ...base.meta, ...safe.meta } : base.meta
  };
}

function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function loadDb() {
  if (cache) return cache;
  try {
    cache = normalize(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      console.warn('[store] could not read db.json, starting a fresh database:', err.message);
    }
    cache = emptyDb();
    persist();
  }
  return cache;
}

function saveDb() {
  loadDb();
  persist();
  return cache;
}

module.exports = { loadDb, saveDb, DB_FILE, DATA_DIR };
