'use strict';

/**
 * Phase 1 тесті: тұрақты жоба контексті + инкрементті ақылды файл іздеуші.
 *
 * Тест нақты жобаны былғамауы үшін барлық жұмыс уақытша қалтада жүреді:
 * әр тест өз қалтасын жасап, оған жасанды жоба құрады.
 *
 * Тексеріледі:
 *   • индекстелген файлдар дұрыс табылады, node_modules/.git өткізіледі;
 *   • екінші жинау инкрементті: өзгермеген файлдар қайта оқылмайды;
 *   • файл қосылса/өзгерсе/өшірілсе — өзгерістер дұрыс анықталады;
 *   • іздеуші ұпай бойынша дұрыс реттейді, ext/dir сүзгілері істейді;
 *   • индекс дискіге сақталып, қайта оқылады.
 *
 * Іске қосу: node backend/tests/agent-phase1.test.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const projectContext = require(path.join(__dirname, '..', 'agent', 'project-context.js'));
const { FileIndex, findFiles, scoreFile } = require(path.join(__dirname, '..', 'agent', 'file-finder.js'));

/* ---------------------------------------------------------- көмекші */

let passed = 0;
const ok = (name) => {
  passed += 1;
  console.log(`  ✓ ${name}`);
};

function tempProject(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bilimai-phase1-'));
  for (const [relPath, content] of Object.entries(files)) {
    const abs = path.join(root, relPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return root;
}

function cleanup(root) {
  try {
    fs.rmSync(root, { recursive: true, force: true });
  } catch {
    /* Windows кейде файлды ұстап тұрады — тазалау міндетті емес */
  }
}

/** mtimeMs-ті сақтап, файл мазмұнын өзгертеді (инкрементті сынау үшін). */
function rewrite(root, relPath, content) {
  fs.writeFileSync(path.join(root, relPath), content, 'utf8');
}

const BASE_PROJECT = {
  'package.json': JSON.stringify({ name: 'demo', main: 'server.js', scripts: { start: 'node server.js' }, engines: { node: '>=18' }, dependencies: { pg: '^8.0.0' } }, null, 2),
  'server.js': "'use strict';\nconsole.log('hi');\n",
  'lib/auth.js': "'use strict';\nfunction login() {}\nmodule.exports = { login };\n",
  'lib/ai-settings.js': "'use strict';\nconst DEFAULT = 0.6;\nmodule.exports = { DEFAULT };\n",
  'routes/ai.js': "'use strict';\n// AI route\nmodule.exports = {};\n",
  'README.md': '# Demo\n\nБұл демо жоба.\n',
  'node_modules/pkg/index.js': 'module.exports = 1;\n',
  '.git/config': '[core]\n',
  'assets/logo.png': 'PNGDATA'
};

/* -------------------------------------------------------------- тест */

(function run() {
  /* 1. Негізгі жинау */
  const root = tempProject(BASE_PROJECT);
  try {
    const first = projectContext.buildContext(root, null);
    const paths = first.context.files.map((f) => f.path);

    assert.ok(paths.includes('server.js'), 'server.js индексте болуы керек');
    assert.ok(paths.includes('lib/auth.js'), 'lib/auth.js индексте болуы керек');
    assert.ok(!paths.some((p) => p.startsWith('node_modules/')), 'node_modules өткізілуі керек');
    assert.ok(!paths.some((p) => p.startsWith('.git/')), '.git өткізілуі керек');
    assert.strictEqual(first.changes.added.length, first.context.files.length);
    ok(`индекс құрылды: ${first.context.files.length} файл (node_modules/.git өткізілді)`);

    /* 2. Стек анықтау */
    const stack = first.context.stack;
    assert.ok(stack.languages.some((l) => l.name === 'JavaScript'), 'JavaScript тілі танылуы керек');
    assert.ok(stack.entrypoints.includes('server.js'), 'кіру нүктесі server.js болуы керек');
    assert.ok(stack.frameworks.includes('PostgreSQL (pg)'), 'pg фреймворкі танылуы керек');
    ok(`стек танылды: ${stack.languages[0].name}, кіру: ${stack.entrypoints.join(', ')}`);

    /* 3. Екінші жинау — инкрементті */
    const second = projectContext.buildContext(root, first.context);
    assert.strictEqual(second.changes.added.length, 0, 'жаңа файл болмауы керек');
    assert.strictEqual(second.changes.changed.length, 0, 'өзгерген файл болмауы керек');
    assert.strictEqual(second.changes.reused, first.context.files.length, 'барлығы қайта қолданылуы керек');
    ok(`инкрементті: ${second.changes.reused}/${first.context.files.length} файл қайта қолданылды`);

    /* 4. Өзгерген/қосылған/өшкен файлдар */
    rewrite(root, 'lib/auth.js', "'use strict';\nfunction login() {}\nfunction logout() {}\nmodule.exports = { login, logout };\n");
    rewrite(root, 'routes/ai.js', "'use strict';\n// AI route (өзгертілді)\nmodule.exports = { changed: true };\n");
    fs.writeFileSync(path.join(root, 'routes', 'notes.js'), "'use strict';\nmodule.exports = {};\n", 'utf8');
    fs.unlinkSync(path.join(root, 'README.md'));

    const third = projectContext.buildContext(root, second.context);
    assert.deepStrictEqual(third.changes.changed.sort(), ['lib/auth.js', 'routes/ai.js']);
    assert.deepStrictEqual(third.changes.added, ['routes/notes.js']);
    assert.deepStrictEqual(third.changes.removed, ['README.md']);
    ok('өзгерістер дұрыс анықталды (+1, ~2, −1)');

    /* 5. Сақтау / жүктеу */
    const saved = projectContext.saveContext(third.context, root);
    assert.ok(fs.existsSync(saved), 'индекс файлы жазылуы керек');
    const loaded = projectContext.loadContext(root);
    assert.ok(loaded, 'индекс қайта оқылуы керек');
    assert.strictEqual(loaded.files.length, third.context.files.length);
    ok(`индекс дискіге сақталып, қайта оқылды (${path.basename(saved)})`);

    /* 6. Дайджест */
    const text = projectContext.digest(loaded, { maxBytes: 2000 });
    assert.ok(text.includes('Файлдар:'), 'дайджестте файл саны болуы керек');
    assert.ok(Buffer.byteLength(text, 'utf8') <= 2000, 'дайджест шектеуге сыйюы керек');
    ok('дайджест шақырылды және көлем шегіне сыйды');

    /* 7. `refresh()` — индексті жаңартып, өзін сақтайды */
    rewrite(root, 'server.js', "'use strict';\nconsole.log('changed');\n");
    const refreshed = projectContext.refresh(root);
    assert.deepStrictEqual(refreshed.changes.changed, ['server.js']);
    assert.ok(refreshed.previousGeneratedAt, 'алдыңғы жинау уақыты белгілі болуы керек');
    ok('refresh() индексті жаңартып, өзгерісті сақтады');

    /* 8. Іздеуші: ұпай бойынша реттеу */
    const byName = findFiles(root, 'auth', { limit: 5 });
    assert.ok(byName.length >= 1, 'auth файлы табылуы керек');
    assert.strictEqual(byName[0].path, 'lib/auth.js');
    ok(`іздеу: «auth» → ${byName[0].path} (ұпай ${byName[0].score})`);

    /* 9. Іздеуші: кеңейтім сүзгісі */
    const onlyJs = findFiles(root, 'ai', { limit: 10, ext: '.js' });
    assert.ok(onlyJs.every((hit) => hit.path.endsWith('.js')), 'тек .js файлдар қалуы керек');
    ok(`сүзгі: ext=.js → ${onlyJs.length} нәтиже`);

    /* 10. Іздеуші: қалта сүзгісі */
    const onlyLib = findFiles(root, 'ai', { limit: 10, dir: 'lib' });
    assert.ok(onlyLib.every((hit) => hit.path.startsWith('lib/')), 'тек lib/ ішінен болуы керек');
    ok(`сүзгі: dir=lib → ${onlyLib.length} нәтиже`);

    /* 11. Сәйкессіз сұраныс — бос нәтиже */
    const misses = findFiles(root, 'zzz-unmatched-token', { limit: 10 });
    assert.strictEqual(misses.length, 0, 'сәйкессіз сұраныс бос қайтаруы керек');
    ok('сәйкессіз сұраныс → бос нәтиже');

    /* 12. FileIndex: hydrate + инкрементті refresh */
    const index = new FileIndex(root);
    assert.ok(index.hydrate(loaded), 'сақталған контекстен қалпына келуі керек');
    const before = index.stats.totalFiles;
    const changes = index.refresh();
    assert.ok(changes, 'refresh өзгерістер жиынын қайтаруы керек');
    assert.strictEqual(index.stats.totalFiles, before, 'файл саны өзгермеуі керек');
    ok(`FileIndex: hydrate + refresh (${index.stats.totalFiles} файл)`);

    /* 13. FileIndex: іздеу және get() */
    const hits = index.search('settings', { limit: 5 });
    assert.strictEqual(hits[0].path, 'lib/ai-settings.js');
    assert.ok(index.get('server.js'), 'get() белгілі файлды қайтаруы керек');
    assert.strictEqual(index.get('жоқ/файл.js'), null);
    ok('FileIndex.search + get() дұрыс істейді');

    /* 14. Бос сұраныс — сүзгі режимі */
    const all = index.search('', { limit: 3 });
    assert.strictEqual(all.length, 3, 'бос сұраныс шектеуге дейін қайтаруы керек');
    ok('бос сұраныс → сүзгі режимі (шектеуге дейін)');

    /* 15. scoreFile детерминді және сәйкессіздікте 0 */
    const file = { path: 'lib/auth.js', name: 'auth.js', ext: '.js', dir: 'lib', binary: false, size: 50 };
    assert.ok(scoreFile(file, 'auth') > 0, 'сәйкес сұраныс оң ұпай алуы керек');
    assert.strictEqual(scoreFile(file, 'мүлдем-жоқ-сөз'), 0, 'сәйкессіздік 0 болуы керек');
    ok('scoreFile: сәйкес > 0, сәйкессіз = 0');

    /* 16. language сүзгісі тіл атауымен де, кеңейтіммен де істейді */
    const langByName = findFiles(root, 'ai', { limit: 10, language: 'JavaScript' });
    assert.ok(langByName.length >= 1, 'language=JavaScript нәтиже қайтаруы керек');
    assert.ok(
      langByName.every((hit) => /\.(js|mjs|cjs|jsx)$/.test(hit.path)),
      'language=JavaScript тек JS файлдарды қайтаруы керек'
    );
    const langByExt = findFiles(root, 'ai', { limit: 10, language: 'js' });
    assert.deepStrictEqual(
      langByExt.map((h) => h.path).sort(),
      langByName.map((h) => h.path).sort(),
      'language=js пен language=JavaScript бірдей нәтиже беруі керек'
    );
    ok('сүзгі: language (атауы мен кеңейтімі) — JavaScript/ts баламалары танылады');

    /* 17. Дайджест байт шегінде нақты қалады (кириллица = 2 байт/таңба) */
    const bigContext = {
      version: projectContext.INDEX_VERSION,
      root: 'C:/демо-жоба-атауы-ұзын',
      generatedAt: new Date().toISOString(),
      stats: { totalFiles: 999, textFiles: 900, binaryFiles: 99, totalBytes: 1234567, totalLines: 54321 },
      stack: {
        languages: [{ name: 'JavaScript', files: 500, bytes: 999 }],
        frameworks: ['PostgreSQL (pg)'],
        packageManagers: ['npm'],
        runtimes: ['Node.js >=18'],
        entrypoints: ['backend/server.js'],
        scripts: ['start']
      },
      files: Array.from({ length: 60 }, (_, i) => ({
        path: `backend/қалта/${i}/файл-${i}.js`,
        name: `файл-${i}.js`,
        ext: '.js',
        dir: `backend/қалта/${i}`,
        size: 100 + i,
        binary: false,
        lines: 10,
        hash: null
      }))
    };
    for (const limit of [200, 1000, 4000]) {
      const cut = projectContext.digest(bigContext, { maxBytes: limit });
      const bytes = Buffer.byteLength(cut, 'utf8');
      assert.ok(bytes <= limit, `дайджест ${limit} байт шегінен шықты (${bytes})`);
    }
    ok('дайджест байт шегінде қалады (200/1000/4000 байт, кириллица)');

    /* 18. Бос сұраныс + сүзгілер: сүзгілер әрдайым қолданылуы керек */
    const filterOnly = findFiles(root, '', { limit: 20, dir: 'lib' });
    assert.ok(filterOnly.length >= 1, 'бос сұраныспен де сүзгі нәтиже қайтаруы керек');
    assert.ok(filterOnly.every((hit) => hit.path.startsWith('lib/')), 'тек lib/ файлдары болуы керек');
    const filterOnlyExt = findFiles(root, '', { limit: 20, ext: 'md' });
    assert.ok(filterOnlyExt.every((hit) => hit.path.endsWith('.md')), 'ext сүзгісі бос сұраныста да істеуі керек');

    // Ұпай ешқашан 0/теріс болмауы керек — әйтпесе нәтиже үнсіз жоғалады
    const emptyScore = scoreFile(
      { path: 'a/b/c/d/e.js', name: 'e.js', ext: '.js', dir: 'a/b/c/d', binary: false, size: 99999 },
      '',
      {}
    );
    assert.ok(emptyScore > 0, `бос сұраныс оң ұпай беруі керек (алды: ${emptyScore})`);
    ok('бос сұраныс + сүзгілер: сүзгілер қолданылады, ұпай оң');

    console.log(`\nPHASE 1 OK: ${passed}/18 өтті`);
    process.exit(0);
  } finally {
    cleanup(root);
  }
})();
