'use strict';

/**
 * Жергілікті backend/data/db.json ішіндегі аккаунттар мен прогресс-тарихты
 * Neon PostgreSQL-ге бір рет көшіреді.
 *
 * Қолдану:
 *   $env:DATABASE_URL = "postgresql://..."   (PowerShell)
 *   node backend/tools/import-db.js
 *
 * Ережелер:
 *   • app_state ішінде дерек бар болса — ештеңе өзгертпей тоқтайды;
 *   • сессиялар көшірілмейді (олар бір ортаға байланған);
 *   • файл өзгертілмейді, ешқандай commit жасалмайды.
 */

const fs = require('fs');
const path = require('path');

const SEED_FILE = path.join(__dirname, '..', 'data', 'db.json');
const STATE_KEY = 'bilimai:db';

function fail(message) {
  console.error(`[import] ${message}`);
  process.exit(1);
}

const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
if (!DATABASE_URL) {
  fail('DATABASE_URL орнатылмаған. Мысал:  $env:DATABASE_URL="postgresql://..."');
}
if (!fs.existsSync(SEED_FILE)) {
  fail(`${SEED_FILE} табылмады — көшіретін дерек жоқ.`);
}

let seed;
try {
  seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
} catch (err) {
  fail(`db.json оқылмады: ${err.message}`);
}

const { Pool } = require('pg');
const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: /sslmode=disable/.test(DATABASE_URL) || /localhost|127\.0\.0\.1/.test(DATABASE_URL)
    ? false
    : { rejectUnauthorized: false },
  max: 1
});

(async () => {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS app_state (
       state_key TEXT PRIMARY KEY,
       state_value JSONB NOT NULL,
       updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`
  );

  const existing = await pool.query('SELECT state_value FROM app_state WHERE state_key = $1', [STATE_KEY]);
  if (existing.rows.length) {
    const current = existing.rows[0].state_value || {};
    const count = Array.isArray(current.users) ? current.users.length : 0;
    fail(`Дерекқорда дерек бар (${count} аккаунт). Босағанша көшірмеймін.`);
  }

  const payload = {
    users: Array.isArray(seed.users) ? seed.users : [],
    sessions: {}, // сессиялар әдейі тасталады
    progress: seed.progress && typeof seed.progress === 'object' ? seed.progress : {},
    meta: {
      createdAt: seed.meta && seed.meta.createdAt ? seed.meta.createdAt : new Date().toISOString(),
      importedAt: new Date().toISOString(),
      version: 2
    }
  };

  await pool.query(
    `INSERT INTO app_state (state_key, state_value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (state_key) DO NOTHING`,
    [STATE_KEY, JSON.stringify(payload)]
  );

  console.log(`[import] көшірілді: ${payload.users.length} аккаунт, ${Object.keys(payload.progress).length} прогресс жазбасы.`);
  console.log('[import] сессиялар көшірілген жоқ — қолданушылар қайта кіреді.');
})()
  .catch((err) => {
    console.error('[import] қате:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
