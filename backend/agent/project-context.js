'use strict';

/**
 * Жоба контексті — тұрақты (persistent) индекс.
 *
 * Мақсаты: AI агент жобаны әр сұраныста нөлден оқып шықпауы керек. Жоба
 * туралы жинақы құрылым (файл ағашы, өлшемдер, тілдер, стек, кіру нүктелері)
 * бір рет жиналып, `.bilimai/project-context.json` файлында сақталады, ал
 * келесі жинау тек өзгерген файлдарды қайта оқиды.
 *
 * Инкременттілік негізі — `path + size + mtimeMs` үштігі: олар өзгермесе,
 * алдыңғы индекстен файл жазбасы сол күйінде қайта қолданылады (жол саны,
 * hash қайта есептелмейді). Бұл үлкен жобада да индексті арзан ұстайды.
 *
 * Барлық жолдар — POSIX стиліндегі жобаға қатысты салыстырмалы жолдар
 * (`backend/server.js`), сондықтан индекс бір платформада жиналып, басқа
 * платформада оқылса да бұзылмайды.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Жоба түбірі — әдепкі бойынша осы модульден екі деңгей жоғары. */
const DEFAULT_ROOT = path.resolve(__dirname, '..', '..');

const STATE_DIR = '.bilimai';
const INDEX_FILE = 'project-context.json';
const INDEX_VERSION = 1;

/** Жобаның көлеміне қатысы жоқ, әрдайым өткізіп жіберілетін қалталар. */
const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'out',
  'coverage',
  '.cache',
  '.next',
  '.nuxt',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  '.idea',
  '.vscode',
  'copies',
  STATE_DIR
]);

const IGNORED_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

/** Екілік файлдар: мазмұны оқылмайды, бірақ атауы бойынша табылады. */
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff',
  '.pdf', '.zip', '.gz', '.tar', '.7z', '.rar',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.mp3', '.mp4', '.mov', '.avi', '.wav', '.webm',
  '.sqlite', '.db', '.exe', '.dll', '.so', '.dylib', '.class', '.jar', '.wasm'
]);

const LANG_BY_EXT = {
  '.js': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.jsx': 'JavaScript',
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.json': 'JSON',
  '.md': 'Markdown',
  '.css': 'CSS',
  '.scss': 'CSS',
  '.html': 'HTML',
  '.py': 'Python',
  '.go': 'Go',
  '.rs': 'Rust',
  '.java': 'Java',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.sql': 'SQL',
  '.yml': 'YAML',
  '.yaml': 'YAML',
  '.sh': 'Shell',
  '.ps1': 'PowerShell',
  '.toml': 'TOML',
  '.xml': 'XML'
};

/** package.json тәуелділіктерінен танылатын стек. */
const FRAMEWORKS = {
  express: 'Express',
  fastify: 'Fastify',
  koa: 'Koa',
  next: 'Next.js',
  nuxt: 'Nuxt',
  react: 'React',
  vue: 'Vue',
  svelte: 'Svelte',
  '@angular/core': 'Angular',
  pg: 'PostgreSQL (pg)',
  postgres: 'PostgreSQL',
  mongoose: 'MongoDB (Mongoose)',
  prisma: 'Prisma',
  sequelize: 'Sequelize',
  tailwindcss: 'Tailwind CSS',
  jest: 'Jest',
  vitest: 'Vitest',
  mocha: 'Mocha',
  playwright: 'Playwright'
};

/** Мәтіндік файлдың мазмұны осы шектен үлкен болса оқылмайды. */
const MAX_TEXT_BYTES = 512 * 1024;

/** Бір жүрісте қаралатын файл санының қорғаныс шегі. */
const MAX_WALK_FILES = 20000;

/* -------------------------------------------------------------- жолдар */

function stateDir(root) {
  return path.join(root, STATE_DIR);
}

function indexPath(root) {
  return path.join(stateDir(root), INDEX_FILE);
}

/** Жүйелік бөлгішті POSIX-жолға келтіреді. */
function toPosix(relPath) {
  return String(relPath).split(path.sep).join('/');
}

/* -------------------------------------------------------------- аралау */

/**
 * Жоба файлдарының тізімі (салыстырмалы POSIX жолдар, сұрыпталған).
 *
 * Символдық сілтемелер әдейі өткізіледі: олар цикл жасап, аралауды
 * шексіз айналдыруы мүмкін.
 */
function walk(root, options = {}) {
  const ignoredDirs = options.ignoredDirs || IGNORED_DIRS;
  const ignoredFiles = options.ignoredFiles || IGNORED_FILES;
  const limit = options.limit || MAX_WALK_FILES;

  const files = [];
  const stack = [''];

  while (stack.length) {
    const relDir = stack.pop();
    const absDir = relDir ? path.join(root, relDir) : root;

    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      continue; // рұқсат жоқ немесе жоғалып кеткен қалта — өткіземіз
    }

    for (const entry of entries) {
      const childRel = relDir ? `${relDir}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        if (ignoredDirs.has(entry.name)) continue;
        stack.push(childRel);
        continue;
      }

      if (entry.isFile()) {
        if (ignoredFiles.has(entry.name)) continue;
        files.push(childRel);
        if (files.length >= limit) return files.sort();
        continue;
      }

      // символдық сілтеме / арнайы файл — қатысы жоқ
    }
  }

  return files.sort();
}

/* ------------------------------------------------------- файл сипаты */

function countLines(text) {
  if (!text) return 0;
  let lines = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) lines += 1;
  }
  return lines;
}

function sha1(text) {
  return crypto.createHash('sha1').update(text).digest('hex');
}

/**
 * Бір файлдың индекс жазбасы. `stat` сырттан беріледі — инкрементті
 * жаңартуда оны қайта шақырмау үшін.
 */
function describeFile(root, relPath, stat) {
  const name = path.posix.basename(relPath);
  const ext = path.posix.extname(name).toLowerCase();
  const dir = path.posix.dirname(relPath) === '.' ? '' : path.posix.dirname(relPath);
  const size = stat.size;

  const record = {
    path: relPath,
    name,
    ext,
    dir,
    size,
    mtimeMs: Math.round(stat.mtimeMs),
    binary: BINARY_EXT.has(ext),
    lines: null,
    hash: null
  };

  if (!record.binary && size <= MAX_TEXT_BYTES) {
    try {
      const text = fs.readFileSync(path.join(root, relPath), 'utf8');
      record.lines = countLines(text);
      record.hash = sha1(text);
    } catch {
      record.binary = true; // оқылмады — мазмұнсыз файл ретінде қалдырамыз
    }
  }

  if (record.binary && size > 0 && size <= 1024 * 1024) {
    // кішкентай екілік файлдың да hash-ы пайдалы: ауысқанын бірден көреміз
    try {
      record.hash = sha1(fs.readFileSync(path.join(root, relPath)));
    } catch {
      record.hash = null;
    }
  }

  return record;
}

/** Ескі жазбаны қайта қолдануға бола ма? (path+size+mtimeMs өзгермеген) */
function reusable(previous, stat) {
  return (
    previous &&
    previous.size === stat.size &&
    previous.mtimeMs === Math.round(stat.mtimeMs)
  );
}

/* ---------------------------------------------------------- жинақтау */

function readPackageJson(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  } catch {
    return null;
  }
}

function scriptCommand(scripts, name) {
  const value = scripts && scripts[name];
  return typeof value === 'string' ? value.trim() : '';
}

/** Стек: тілдер, орындалу ортасы, менеджерлер, фреймворктер, кіру нүктелері. */
function detectStack(root, files, pkg) {
  const languages = {};
  for (const file of files) {
    const lang = LANG_BY_EXT[file.ext];
    if (!lang) continue;
    const bucket = languages[lang] || { files: 0, bytes: 0 };
    bucket.files += 1;
    bucket.bytes += file.size;
    languages[lang] = bucket;
  }

  const deps = Object.assign({}, pkg && pkg.dependencies, pkg && pkg.devDependencies);
  const frameworks = [];
  for (const [dep, label] of Object.entries(FRAMEWORKS)) {
    if (Object.prototype.hasOwnProperty.call(deps, dep)) frameworks.push(label);
  }

  const entrypoints = [];
  if (pkg && typeof pkg.main === 'string' && pkg.main.trim()) entrypoints.push(toPosix(pkg.main.trim()));
  const startCmd = scriptCommand(pkg && pkg.scripts, 'start');
  const startTarget = startCmd.replace(/^node\s+/, '').trim();
  if (startTarget && !startTarget.startsWith('-')) entrypoints.push(toPosix(startTarget));

  const known = ['server.js', 'index.js', 'app.js', 'backend/server.js', 'src/index.js', 'src/main.js'];
  const presentPaths = new Set(files.map((f) => f.path));
  for (const candidate of known) {
    if (presentPaths.has(candidate)) entrypoints.push(candidate);
  }

  const uniqueEntrypoints = [...new Set(entrypoints)].filter((p) => presentPaths.has(p));

  const MANIFEST_MANAGERS = [
    ['package-lock.json', 'npm'],
    ['pnpm-lock.yaml', 'pnpm'],
    ['yarn.lock', 'yarn'],
    ['poetry.lock', 'Poetry'],
    ['requirements.txt', 'pip'],
    ['go.mod', 'Go modules'],
    ['Cargo.toml', 'Cargo']
  ];
  const packageManagers = MANIFEST_MANAGERS.filter(([manifest]) => presentPaths.has(manifest)).map(([, label]) => label);

  const runtimes = [];
  if (pkg && pkg.engines && pkg.engines.node) runtimes.push(`Node.js ${pkg.engines.node}`);

  return {
    languages: Object.entries(languages)
      .sort((a, b) => b[1].files - a[1].files || b[1].bytes - a[1].bytes)
      .map(([name, bucket]) => ({ name, files: bucket.files, bytes: bucket.bytes })),
    frameworks,
    packageManagers,
    runtimes,
    entrypoints: uniqueEntrypoints,
    scripts: pkg && pkg.scripts ? Object.keys(pkg.scripts).sort() : []
  };
}

function summarize(files) {
  const byExt = {};
  let textFiles = 0;
  let binaryFiles = 0;
  let totalBytes = 0;
  let totalLines = 0;

  for (const file of files) {
    totalBytes += file.size;
    if (file.binary) binaryFiles += 1;
    else textFiles += 1;
    if (typeof file.lines === 'number') totalLines += file.lines;
    const key = file.ext || '(none)';
    byExt[key] = (byExt[key] || 0) + 1;
  }

  return {
    totalFiles: files.length,
    textFiles,
    binaryFiles,
    totalBytes,
    totalLines,
    byExt: Object.fromEntries(Object.entries(byExt).sort((a, b) => b[1] - a[1]))
  };
}

/**
 * Контекстті жинайды. `previous` берілсе — тек өзгерген файлдар қайта оқылады.
 *
 * Қайтарады: контекст нысаны + өзгерістер жиыны
 * (`added` / `changed` / `removed` / `unchanged` / `reused`).
 */
function buildContext(root = DEFAULT_ROOT, previous = null) {
  const started = Date.now();
  const absRoot = path.resolve(root);

  const previousByPath = new Map();
  if (previous && Array.isArray(previous.files)) {
    for (const file of previous.files) {
      if (file && typeof file.path === 'string') previousByPath.set(file.path, file);
    }
  }

  const paths = walk(absRoot);
  const seen = new Set();
  const files = [];
  const changes = { added: [], changed: [], removed: [], unchanged: 0, reused: 0 };

  for (const relPath of paths) {
    seen.add(relPath);

    let stat;
    try {
      stat = fs.statSync(path.join(absRoot, relPath));
    } catch {
      continue; // файл аралау мен stat арасында жоғалып кетті
    }
    if (!stat.isFile()) continue;

    const previousRecord = previousByPath.get(relPath);

    if (reusable(previousRecord, stat)) {
      files.push(previousRecord);
      changes.unchanged += 1;
      changes.reused += 1;
      continue;
    }

    const record = describeFile(absRoot, relPath, stat);
    files.push(record);

    if (!previousRecord) changes.added.push(relPath);
    else changes.changed.push(relPath);
  }

  for (const previousPath of previousByPath.keys()) {
    if (!seen.has(previousPath)) changes.removed.push(previousPath);
  }
  changes.removed.sort();

  const pkg = readPackageJson(absRoot);
  const stats = summarize(files);

  return {
    context: {
      version: INDEX_VERSION,
      root: absRoot,
      generatedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      stats,
      stack: detectStack(absRoot, files, pkg),
      files
    },
    changes
  };
}

/* ------------------------------------------------------------ сақтау */

function saveContext(context, root = context.root || DEFAULT_ROOT) {
  const dir = stateDir(root);
  fs.mkdirSync(dir, { recursive: true });

  const target = indexPath(root);
  const temp = `${target}.${process.pid}.tmp`;
  // Алдымен уақытша файлға жазып, соңында rename жасаймыз: жартылай
  // жазылған индекс келесі оқуда «бүлінген» болып көрінбеуі үшін.
  fs.writeFileSync(temp, `${JSON.stringify(context, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, target);
  return target;
}

function loadContext(root = DEFAULT_ROOT) {
  try {
    const raw = fs.readFileSync(indexPath(root), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== INDEX_VERSION || !Array.isArray(parsed.files)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Индексті жаңартады: алдыңғы күйді оқып, тек өзгерген жерін қайта жинайды,
 * нәтижесін қайтадан сақтайды.
 */
function refresh(root = DEFAULT_ROOT) {
  const absRoot = path.resolve(root);
  const previous = loadContext(absRoot);
  const { context, changes } = buildContext(absRoot, previous);
  const saved = saveContext(context, absRoot);
  return { context, changes, saved, previousGeneratedAt: previous ? previous.generatedAt : null };
}

/* ------------------------------------------------------------ дайджест */

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Модельге/адамға беруге ыңғайлы қысқаша мәтін (Markdown).
 * `maxBytes` — промптқа кететін көлемді шектеу.
 */
function digest(context, options = {}) {
  if (!context) return '';
  const maxBytes = options.maxBytes || 4000;
  const topDirs = options.topDirs || 12;

  const lines = [];
  lines.push(`# Жоба контексті: ${path.basename(context.root)}`);
  lines.push('');
  lines.push(`- Файлдар: ${context.stats.totalFiles} (мәтіндік: ${context.stats.textFiles}, екілікті: ${context.stats.binaryFiles})`);
  lines.push(`- Көлемі: ${formatBytes(context.stats.totalBytes)}, жолдар: ${context.stats.totalLines}`);
  if (context.stack.languages.length) {
    lines.push(`- Тілдер: ${context.stack.languages.slice(0, 5).map((l) => `${l.name} (${l.files})`).join(', ')}`);
  }
  if (context.stack.frameworks.length) {
    lines.push(`- Стек: ${context.stack.frameworks.join(', ')}`);
  }
  if (context.stack.runtimes.length) lines.push(`- Орта: ${context.stack.runtimes.join(', ')}`);
  if (context.stack.entrypoints.length) {
    lines.push(`- Кіру нүктелері: ${context.stack.entrypoints.join(', ')}`);
  }

  // Қалталар бойынша қорытынды
  const dirs = new Map();
  for (const file of context.files) {
    const key = file.dir || '.';
    const bucket = dirs.get(key) || { files: 0, bytes: 0 };
    bucket.files += 1;
    bucket.bytes += file.size;
    dirs.set(key, bucket);
  }
  const top = [...dirs.entries()].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, topDirs);
  if (top.length) {
    lines.push('');
    lines.push('## Қалталар');
    for (const [dir, bucket] of top) {
      lines.push(`- \`${dir}\` — ${bucket.files} файл, ${formatBytes(bucket.bytes)}`);
    }
  }

  let text = lines.join('\n');
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    // Шек байтпен өлшенеді, ал `slice` таңбамен кеседі. Кириллицада бір таңба
    // 2 байт болғандықтан, байт бюджетінің жартысын таңба саны ретінде
    // алып, содан кейін дәл байт шегіне дейін қысқартамыз.
    let budget = Math.max(1, Math.ceil(maxBytes / 2) - 2);
    let cut = text.slice(0, budget);
    while (Buffer.byteLength(cut, 'utf8') > maxBytes && cut.length > 1) {
      budget = Math.floor(cut.length * 0.8);
      cut = cut.slice(0, budget);
    }
    text = `${cut.trimEnd()}\n…`;
    // Соңғы эллипсисті қосқанда да шектен шықпауын қамтамасыз етеміз.
    while (Buffer.byteLength(text, 'utf8') > maxBytes && text.length > 2) {
      text = `${text.slice(0, -2).trimEnd()}\n…`;
    }
  }
  return text;
}

module.exports = {
  DEFAULT_ROOT,
  STATE_DIR,
  INDEX_FILE,
  INDEX_VERSION,
  IGNORED_DIRS,
  MAX_TEXT_BYTES,
  stateDir,
  indexPath,
  toPosix,
  walk,
  describeFile,
  buildContext,
  saveContext,
  loadContext,
  refresh,
  digest
};
