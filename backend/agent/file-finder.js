'use strict';

/**
 * Ақылды файл іздеуші (incremental smart file finder).
 *
 * Екі түрлі жолмен жұмыс істейді:
 *   1. `FileIndex` — жадтағы инкрементті индекс. Файлдар каталогы бір рет
 *      құрылады, кейін тек `refresh()` шақырылғанда өзгерген файлдар қайта
 *      оқылады. Сұраныс кезінде диск қайта аралады.
 *   2. `findFiles()` — бір реттік іздеу: индексті жадта ұстамай, тікелей
 *      аралау + сүзгі.
 *
 * Ұпайлау (scoring) ниетке байланысты:
 *   • дал атау            → ең жоғары ұпай,
 *   • атау ішіндегі бөлік → орташа,
 *   • қалта атауы         → орташа,
 *   • файл мазмұны        → төмен (мәтіндік файлдарда ғана).
 *
 * Нәтиже әрдайым детерминді: ұпай тең болса — жол бойынша алфавиттік рет.
 */

const fs = require('fs');
const path = require('path');

const MAX_SEARCH_FILE_BYTES = 512 * 1024;
const DEFAULT_LIMIT = 20;

/** Тіл атауы → негізгі кеңейтім (сүзгі үшін). */
const LANG_EXT = {
  javascript: 'js',
  typescript: 'ts',
  python: 'py',
  markdown: 'md',
  yaml: 'yml',
  html: 'html',
  css: 'css',
  json: 'json',
  sql: 'sql',
  shell: 'sh',
  powershell: 'ps1'
};

/* ------------------------------------------------------------- сүзгі */

/**
 * Суреттелетін ниет: `query` бос болса — барлығы сәйкес келеді (сүзгі режимі).
 */
function normalizeQuery(query) {
  return String(query || '').trim().toLowerCase();
}

function isTextFile(absPath, size) {
  if (size > MAX_SEARCH_FILE_BYTES) return false;
  return true;
}

function contentContains(absPath, needle) {
  try {
    const text = fs.readFileSync(absPath, 'utf8');
    return text.toLowerCase().includes(needle);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------ ұпайлау */

/**
 * Бір файл үшін ұпай. Сәйкессіздікте — 0.
 *
 * @param {object} file     — индекс жазбасы (path, name, ext, dir, binary, size)
 * @param {string} query    — кіші әріпке келтірілген сұраныс таңбалары
 * @param {object} options  — { content, language, ext, dir }
 */
function scoreFile(file, query, options = {}) {
  const tokens = query.split(/\s+/).filter(Boolean);

  const name = file.name.toLowerCase();
  const dir = String(file.dir || '').toLowerCase();
  const fullPath = file.path.toLowerCase();
  const ext = String(file.ext || '').toLowerCase();
  const stem = ext ? name.slice(0, name.length - ext.length) : name;

  let score = 0;

  // Сұраныс бос болса — тек сүзгі режимі: таңбалар тексерілмейді, бірақ
  // ext/language/dir сүзгілері әрдайым қолданылуы керек.
  for (const token of tokens) {
    let tokenScore = 0;

    if (stem === token) tokenScore += 100;
    else if (name === token) tokenScore += 90;
    else if (stem.startsWith(token)) tokenScore += 60;
    else if (name.includes(token)) tokenScore += 40;
    else if (dir && dir.split('/').some((part) => part === token)) tokenScore += 30;
    else if (dir.includes(token)) tokenScore += 15;
    else if (fullPath.includes(token)) tokenScore += 10;
    else if (options.content && !file.binary) {
      // мазмұнды тексеру — ең қымбат, сондықтан соңғы кезекте
      const absPath = options.root ? path.join(options.root, file.path) : null;
      if (absPath && isTextFile(absPath, file.size) && contentContains(absPath, token)) tokenScore += 5;
    }

    if (!tokenScore) return 0; // барлық таңба сәйкесуі керек
    score += tokenScore;
  }

  // Сүзгілер: кеңейтім, тіл, қалта
  if (options.ext) {
    const wanted = String(options.ext).toLowerCase().replace(/^\./, '');
    if (ext.replace(/^\./, '') !== wanted) return 0;
    score += 5;
  }
  if (options.language) {
    // Тіл атауымен («JavaScript») немесе кеңейтіммен («js») сүзуге болады.
    const wanted = String(options.language).toLowerCase().replace(/^\./, '');
    const extName = ext.replace(/^\./, '');
    const wantedExt = LANG_EXT[wanted] || wanted;
    const matchesExt = extName === wantedExt;
    // `.yml`/`.yaml`, `.js`/`.mjs` сияқты балама кеңейтімдер
    const matchesAlt =
      (wantedExt === 'yml' && extName === 'yaml') ||
      (wantedExt === 'yaml' && extName === 'yml') ||
      (wantedExt === 'js' && ['mjs', 'cjs', 'jsx'].includes(extName)) ||
      (wantedExt === 'ts' && ['tsx', 'mts', 'cts'].includes(extName));
    if (!matchesExt && !matchesAlt) return 0;
    score += 5;
  }
  if (options.dir) {
    const wanted = String(options.dir).replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\/$/, '').toLowerCase();
    if (wanted && !(dir === wanted || dir.startsWith(`${wanted}/`))) return 0;
    score += 5;
  }

  // Таяз файлдар сәл артық: түбірге жақын файл әдетте маңыздырақ
  const depth = file.path.split('/').length - 1;
  score -= depth * 2;

  // Кішкентай файлдар — оқуға тиімді
  if (file.size < 4096) score += 2;

  return Math.max(score, 1);
}

/* ------------------------------------------------ бір реттік іздеу */

/**
 * Индекссіз, тікелей дискіден іздеу (бір реттік сұраныстарға).
 * `walk` және `describeFile` — project-context модулінен келеді.
 */
function findFiles(root, query, options = {}) {
  const { walk, describeFile } = options.projectContext || require('./project-context');
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : DEFAULT_LIMIT;
  const absRoot = path.resolve(root || (options.projectContext && options.projectContext.DEFAULT_ROOT) || '.');
  const needle = normalizeQuery(query);

  const paths = walk(absRoot);
  const results = [];

  for (const relPath of paths) {
    let stat;
    try {
      stat = fs.statSync(path.join(absRoot, relPath));
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;

    const file = describeFile(absRoot, relPath, stat);
    const score = scoreFile(file, needle, { ...options, root: absRoot });
    if (!score) continue;

    results.push({
      path: file.path,
      name: file.name,
      dir: file.dir,
      size: file.size,
      lines: file.lines,
      binary: file.binary,
      score
    });
  }

  return rank(results, limit);
}

/** Ұпай бойынша кему, тең болса — жол бойынша өсу. Детерминді. */
function rank(results, limit) {
  return results
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .slice(0, limit);
}

/* ------------------------------------------------- инкрементті индекс */

/**
 * Жадтағы инкрементті іздеу индексі.
 *
 * Индекс `project-context` файл жазбаларын қайта қолданады, сондықтан
 * дискіні толық қайта араламай-ақ жаңарады: аралау тек атауларды жинайды,
 * ал өзгермеген файлдың мазмұны/жол саны қайта есептелмейді.
 */
class FileIndex {
  constructor(root) {
    this.root = path.resolve(root || '.');
    this.files = [];
    this.stats = { totalFiles: 0, indexedAt: null, durationMs: 0 };
    this._byPath = new Map();
  }

  /**
   * Сақталған контекстен индексті қалпына келтіреді — содан кейін `refresh()`
   * бар болғаны өзгерген файлдарды қайта есептейді.
   */
  hydrate(context) {
    if (!context || !Array.isArray(context.files) || !context.files.length) return false;
    this.files = context.files;
    this._byPath = new Map(context.files.map((f) => [f.path, f]));
    this.stats = {
      totalFiles: context.files.length,
      indexedAt: context.generatedAt || null,
      durationMs: 0
    };
    return true;
  }

  /** Индексті толық құрады (кэшті елемейді). */
  rebuild(context) {
    const started = Date.now();
    const { buildContext } = require('./project-context');

    let records;
    if (context && Array.isArray(context.files)) {
      records = context.files;
    } else {
      records = buildContext(this.root, null).context.files;
    }

    this.files = records;
    this._byPath = new Map(records.map((f) => [f.path, f]));
    this.stats = {
      totalFiles: records.length,
      indexedAt: new Date().toISOString(),
      durationMs: Date.now() - started
    };
    return this.stats;
  }

  /**
   * Инкрементті жаңарту: өзгерген/қосылған файлдар қайта оқылады, өшкендер
   * алынады. Қайтарылады — өзгерістер жиыны.
   */
  refresh() {
    const { buildContext } = require('./project-context');
    const { context, changes } = buildContext(this.root, { files: this.files });
    this.files = context.files;
    this._byPath = new Map(context.files.map((f) => [f.path, f]));
    this.stats = {
      totalFiles: context.files.length,
      indexedAt: new Date().toISOString(),
      durationMs: context.durationMs
    };
    return changes;
  }

  /** Индекстелген файлдар бойынша іздеу. */
  search(query, options = {}) {
    const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : DEFAULT_LIMIT;
    const needle = normalizeQuery(query);

    const results = [];
    for (const file of this.files) {
      const score = scoreFile(file, needle, { ...options, root: this.root });
      if (!score) continue;
      results.push({
        path: file.path,
        name: file.name,
        dir: file.dir,
        size: file.size,
        lines: file.lines,
        binary: file.binary,
        score
      });
    }
    return rank(results, limit);
  }

  /** Жол бойынша нақты файл жазбасы (бар болса). */
  get(relPath) {
    return this._byPath.get(String(relPath).replace(/\\/g, '/')) || null;
  }
}

module.exports = {
  DEFAULT_LIMIT,
  LANG_EXT,
  normalizeQuery,
  scoreFile,
  rank,
  findFiles,
  FileIndex
};
