'use strict';

/**
 * Жоба контекстінің CLI-і.
 *
 *   node backend/agent/cli.js            # индексті жаңарту + қысқаша есеп
 *   node backend/agent/cli.js --digest   # индексті жаңартып, модельге арналған дайджест
 *   node backend/agent/cli.js --find "ai"     # ақылды файл іздеуші
 *   node backend/agent/cli.js --find "ai" --limit 5 --ext js
 *   node backend/agent/cli.js --status   # индекстің күйі
 *
 * Жоба түбірі — ағымдағы қалта (немесе `--root <жол>`).
 */

const path = require('path');
const projectContext = require('./project-context');
const { FileIndex } = require('./file-finder');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--root') {
      args.root = argv[i + 1];
      i += 1;
    } else if (token === '--find') {
      args.find = argv[i + 1] === undefined ? '' : argv[i + 1];
      i += 1;
    } else if (token === '--limit') {
      args.limit = Number(argv[i + 1]);
      i += 1;
    } else if (token === '--ext') {
      args.ext = argv[i + 1];
      i += 1;
    } else if (token === '--dir') {
      args.dir = argv[i + 1];
      i += 1;
    } else if (token === '--language' || token === '--lang') {
      args.language = argv[i + 1];
      i += 1;
    } else if (token.startsWith('--')) {
      args[token.slice(2)] = true;
    } else {
      args._.push(token);
    }
  }
  return args;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = path.resolve(args.root || process.cwd());

  if (args.status) {
    const stored = projectContext.loadContext(root);
    if (!stored) {
      console.log(`Индекс жоқ: ${projectContext.indexPath(root)}`);
      console.log('Жасау үшін: node backend/agent/cli.js');
      return 0;
    }
    console.log(`Индекс: ${projectContext.indexPath(root)}`);
    console.log(`Жасалған: ${stored.generatedAt}`);
    console.log(`Файлдар: ${stored.stats.totalFiles} (мәтін: ${stored.stats.textFiles})`);
    console.log(`Көлемі: ${formatBytes(stored.stats.totalBytes)}`);
    return 0;
  }

  if (args.find !== undefined) {
    const index = new FileIndex(root);
    const stored = projectContext.loadContext(root);
    if (stored && index.hydrate(stored)) {
      const changes = index.refresh();
      const touched = changes.added.length + changes.changed.length + changes.removed.length;
      if (touched) console.error(`(индекс жаңартылды: ${touched} өзгеріс)`);
    } else {
      index.rebuild();
    }

    const results = index.search(args.find, {
      limit: Number.isInteger(args.limit) ? args.limit : 10,
      ext: args.ext,
      dir: args.dir,
      language: args.language
    });

    if (!results.length) {
      console.log('Ештеңе табылмады.');
      return 0;
    }
    for (const hit of results) {
      const size = formatBytes(hit.size);
      const lines = hit.lines === null ? '—' : `${hit.lines} жол`;
      console.log(`${String(hit.score).padStart(4)}  ${hit.path}  (${size}, ${lines})`);
    }
    return 0;
  }

  const { context, changes, saved, previousGeneratedAt } = projectContext.refresh(root);

  if (args.digest) {
    console.log(projectContext.digest(context));
    console.error(`\n(индекс: ${saved})`);
    return 0;
  }

  console.log(`Жоба: ${context.root}`);
  console.log(`Индекс: ${saved}`);
  console.log(`Алдыңғы жинау: ${previousGeneratedAt || 'жоқ (бірінші рет)'}`);
  console.log('');
  console.log(`Файлдар:   ${context.stats.totalFiles} (мәтін: ${context.stats.textFiles}, екілік: ${context.stats.binaryFiles})`);
  console.log(`Көлемі:    ${formatBytes(context.stats.totalBytes)}`);
  console.log(`Жолдар:    ${context.stats.totalLines}`);
  console.log(`Уақыты:    ${context.durationMs} мс`);
  console.log('');
  console.log(`Өзгерістер: +${changes.added.length} жаңа, ~${changes.changed.length} өзгерген, -${changes.removed.length} өшкен, =${changes.reused} қайта қолданылды`);
  if (context.stack.languages.length) {
    console.log(`Тілдер:    ${context.stack.languages.slice(0, 5).map((l) => `${l.name} (${l.files})`).join(', ')}`);
  }
  if (context.stack.frameworks.length) console.log(`Стек:      ${context.stack.frameworks.join(', ')}`);
  if (context.stack.entrypoints.length) console.log(`Кіру:      ${context.stack.entrypoints.join(', ')}`);
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { parseArgs, main };
