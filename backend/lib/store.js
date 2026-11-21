'use strict';

/**
 * Дерекқор қабаты — PostgreSQL (Neon).
 *
 * Бұл жоба тек хостингте істейді. Барлық деректің жалғыз көзі — дерекқор:
 * аккаунттар, сессиялар және прогресс `app_state` кестесіндегі бір JSONB
 * жазбасында сақталады. Жергілікті файл режимі жоқ: сервер дискіден
 * ешқандай дерек оқымайды және жазбайды.
 *
 *   DATABASE_URL — міндетті орта айнымалысы. Жоқ болса сервер әдейі
 *   іске қосылмайды: үнсіз файлға жазып, келесі деплойда деректерді
 *   жоғалтып алу — ең қауіпті «жұмыс істеп тұрған сияқты» ақау.
 *
 * Жазу тәртібі: жадтағы көшірме өзгертіледі → saveDb() кезекке қояды →
 * кезек бір-бірлеп `INSERT ... ON CONFLICT DO UPDATE` жасайды. Осылайша
 * бір уақыттағы бірнеше сұраныс бір-бірін басып жазбайды.
 */

const { Pool } = require('pg');

const STATE_KEY = 'bilimai:db';

/** Платформа өзі береді; әдепкі — Render-дің әдеттегі порты. */
const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();

let pool = null;
let cache = null;
let saveQueue = Promise.resolve();
let ready = false;
let lastError = null;

function emptyDb() {
  return {
    users: [],
    sessions: {},
    progress: {},
    plans: {},
    activities: {},
    activityDailyAttempts: { date: '', devices: {}, names: {} },
    chats: {},
    meta: { createdAt: new Date().toISOString(), version: 2 }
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
    plans: safe.plans && typeof safe.plans === 'object' ? safe.plans : {},
    activities: safe.activities && typeof safe.activities === 'object' ? safe.activities : {},
    activityDailyAttempts: safe.activityDailyAttempts && typeof safe.activityDailyAttempts === 'object'
      ? { date: String(safe.activityDailyAttempts.date || ''), devices: safe.activityDailyAttempts.devices && typeof safe.activityDailyAttempts.devices === 'object' ? safe.activityDailyAttempts.devices : {}, names: safe.activityDailyAttempts.names && typeof safe.activityDailyAttempts.names === 'object' ? safe.activityDailyAttempts.names : {} }
      : base.activityDailyAttempts,
    chats: safe.chats && typeof safe.chats === 'object' ? safe.chats : {},
    meta: safe.meta && typeof safe.meta === 'object' ? { ...base.meta, ...safe.meta } : base.meta
  };
}

/* ------------------------------------------------------------ байланыс */

/**
 * Neon мен басқа да хостингтік Postgres TLS-ті талап етеді, ал жергілікті
 * контейнерде TLS болмауы мүмкін. `sslmode=disable` немесе loopback хост —
 * TLS жоқ деген белгі.
 */
function resolveSsl(url) {
  const text = String(url || '');
  if (/[?&]sslmode=disable/.test(text)) return false;
  let host = '';
  try {
    host = new URL(text).hostname;
  } catch {
    host = '';
  }
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
  return { rejectUnauthorized: false };
}

function createPool(url = DATABASE_URL) {
  return new Pool({
    connectionString: url,
    ssl: resolveSsl(url),
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });
}

function requireDatabaseUrl() {
  if (DATABASE_URL) return;
  console.error('');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('  СЕРВЕР ІСКЕ ҚОСЫЛМАДЫ: DATABASE_URL орнатылмаған');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('');
  console.error('  Бұл жоба тек хостингте істейді және деректерді PostgreSQL-де');
  console.error('  сақтайды. Жергілікті файлға жазу режимі әдейі алынып тасталды:');
  console.error('  контейнер қайта жасалғанда ол деректер жоғалады.');
  console.error('');
  console.error('  Не істеу керек:');
  console.error('    1) Neon (https://neon.tech) немесе басқа Postgres жасаңыз;');
  console.error('    2) Connection string-ті платформаның Environment бөліміне');
  console.error('       DATABASE_URL деп қосыңыз;');
  console.error('    3) Қайта деплой жасаңыз.');
  console.error('');
  console.error('  Толық нұсқаулық: HOSTING.md');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('');
  process.exit(1);
}

/* -------------------------------------------------------------- жазу */

async function writeNow() {
  const payload = JSON.stringify(cache);
  await pool.query(
    `INSERT INTO app_state (state_key, state_value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (state_key)
     DO UPDATE SET state_value = EXCLUDED.state_value, updated_at = NOW()`,
    [STATE_KEY, payload]
  );
  lastError = null;
}

/**
 * Жадтағы көшірмені дерекқорға жазады. Қатар келген шақырулар бір-бірлеп
 * орындалады, сондықтан соңғы күй әрқашан соңғы жазумен сәйкеседі.
 */
function saveDb() {
  saveQueue = saveQueue
    .catch(() => {})
    .then(() => writeNow())
    .catch((err) => {
      lastError = err;
      console.error('[store] дерекқорға жазу сәтсіз:', err.message);
    });
  return saveQueue;
}

/** Аяқталып жатқан жазуларды күтеді (graceful shutdown). */
function flush() {
  return saveQueue;
}

/* -------------------------------------------------------------- оқу */

function isReadOnlyError(err) {
  return /read-only/i.test(String(err && err.message));
}

/**
 * Байланыс не кім ретінде ашылғанын анықтайды — диагностиканы дәл көрсету
 * үшін (қате пароль ме, оқуға ғана рөл ме, ұйықтап қалған compute ме).
 */
async function probeConnection() {
  try {
    const found = await pool.query(
      `SELECT current_user AS role,
              current_database() AS db,
              current_setting('transaction_read_only') AS read_only`
    );
    const row = found.rows[0] || {};
    return `role=${row.role || '?'}, database=${row.db || '?'}, read_only=${row.read_only || '?'}`;
  } catch {
    return '';
  }
}

async function failStart(err) {
  console.error('');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('  СЕРВЕР ІСКЕ ҚОСЫЛМАДЫ: дерекқорға қосылу мүмкін болмады');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('');
  console.error(`  Себеп: ${err.message}`);

  const facts = await probeConnection();
  if (facts) console.error(`  Байланыс: ${facts}`);
  console.error('');

  if (isReadOnlyError(err) || /read_only=on/.test(facts)) {
    console.error('  Байланыс ОҚУҒА ҒАНА (read-only) режимде ашылды:');
    console.error('  хост пен пароль дұрыс, бірақ бұл connection string жазуға');
    console.error('  рұқсат бермейді. Neon-да бұл әдетте мыналардың бірі:');
    console.error('    • Connect терезесінде Read-only немесе оқу репликасы');
    console.error('      (read replica) endpoint таңдалған;');
    console.error('    • neondb_read_only сияқты оқу ролі таңдалған.');
    console.error('');
    console.error('  Не істеу керек:');
    console.error('    1) Neon → Dashboard → Connect: Branch=main, Database=neondb,');
    console.error('       Role=neondb_owner, Read-only=өшірулі екенін тексеріңіз;');
    console.error('    2) Roles бөлімінде neondb_owner → Reset password, жаңа');
    console.error('       connection string-ті көшіріңіз;');
    console.error('    3) Render → Environment → DATABASE_URL жаңартыңыз — Render');
    console.error('       өзі қайта деплой жасайды.');
  } else {
    console.error('  Тексеріңіз:');
    console.error('    • DATABASE_URL дұрыс па (пароль, хост, база атауы);');
    console.error('    • Neon жобасы ұйықтап қалмаған ба;');
    console.error('    • платформадан сыртқа 5432 портына шығу рұқсат па.');
  }
  console.error('');
  console.error('  Толық нұсқаулық: HOSTING.md');
  console.error('════════════════════════════════════════════════════════════════');
  console.error('');
  process.exit(1);
}

async function bootOnce() {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS app_state (
       state_key TEXT PRIMARY KEY,
       state_value JSONB NOT NULL,
       updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`
  );

  const found = await pool.query('SELECT state_value FROM app_state WHERE state_key = $1', [STATE_KEY]);

  if (found.rows.length) {
    cache = normalize(found.rows[0].state_value);
    console.log(`[store] дерекқордан жүктелді: ${cache.users.length} аккаунт`);
  } else {
    // Бос база — таза күйден бастаймыз. Бастапқы аккаунттар тек қолмен
    // (import құралы арқылы) енгізіледі; сервер жергілікті файлдан ештеңе
    // оқымайды: деректердің жалғыз көзі — дерекқор.
    cache = emptyDb();
    await writeNow();
    console.log('[store] бос дерекқор — таза күймен басталды');
  }
}

/**
 * Сервер іске қосылар алдында бір рет шақырылады: кестені дайындайды,
 * деректерді тек дерекқордан оқиды, бос болса таза күймен бастайды.
 */
async function init(options = {}) {
  if (ready) return cache;
  requireDatabaseUrl();
  pool = options.pool || createPool();

  try {
    await bootOnce();
  } catch (err) {
    // Read-only сессия кейде ALTER ROLE/ALTER DATABASE деңгейінде қойылады —
    // мұны сессия ішінде өшіруге болады. Бір рет байқап көреміз; реплика
    // endpoint болса бұл көмектеспейді және failStart() дәл себебін көрсетеді.
    let lastErr = err;
    if (isReadOnlyError(err)) {
      try {
        await pool.query('SET default_transaction_read_only = off');
        await bootOnce();
        ready = true;
        return cache;
      } catch (retryErr) {
        lastErr = retryErr;
      }
    }
    await failStart(lastErr);
  }

  ready = true;
  return cache;
}

function loadDb() {
  if (!cache) throw new Error('Дерекқор әлі жүктелмеді — init() шақырылмаған.');
  return cache;
}

/** /health үшін: дерекқор шынымен жауап беріп тұр ма? */
async function ping() {
  if (!pool) return false;
  try {
    await pool.query('SELECT 1');
    return true;
  } catch (err) {
    lastError = err;
    return false;
  }
}

function status() {
  return {
    ready,
    database: pool ? (lastError ? 'error' : 'connected') : 'not_configured'
  };
}

async function close() {
  await flush();
  if (pool) await pool.end().catch(() => {});
  pool = null;
  ready = false;
}

module.exports = {
  init,
  loadDb,
  saveDb,
  flush,
  ping,
  status,
  close,
  createPool,
  STATE_KEY
};
