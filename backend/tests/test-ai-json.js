'use strict';
const assert = require('assert');
const { parseModelJson } = require('../lib/ai-json');

let n = 0;
const ok = (name) => { n += 1; console.log(`  ✓ ${name}`); };

// 1. таза JSON
assert.deepStrictEqual(parseModelJson('{"ok": true}'), { ok: true });
ok('таза JSON');

// 2. ``` қоршауы + алдындағы мәтін + соңғы үтір
assert.deepStrictEqual(parseModelJson('Міне нәтиже: ```json\n{"ok": true,}\n```'), { ok: true });
ok('``` қоршауы, мәтін және соңғы үтір');

// 3. // және /* */ түсініктемелер
assert.deepStrictEqual(
  parseModelJson('{\n "terms": [], // терминдер\n "summary": "жақсы", /* негізгі */\n "memory": "есте сақта",\n}'),
  { terms: [], summary: 'жақсы', memory: 'есте сақта' }
);
ok('// және /* */ түсініктемелер');

// 4. жол ішіндегі // бүлінбейді
assert.deepStrictEqual(parseModelJson('{"url": "https://a.kz//b", "note": "1 // 2"}'), { url: 'https://a.kz//b', note: '1 // 2' });
ok('жол ішіндегі // сақталады');

// 5. max_tokens кесіп тастаған жауап — жақшалар жабылады, соңғы жарты элемент алынады
const truncated = '```json\n{\n "questions": [\n  {"q": "Бірінші?", "options": ["A","B","C","D"], "correct": 2},\n  {"q": "Екінші?", "options": ["A","B","C","D"], "correct": 1},\n  {"q": "Үшінші", "options": ["A","B"';
const cut = parseModelJson(truncated);
assert.strictEqual(cut.questions.length, 2, `кесілгеннен 2 сұрақ қалуы керек, алынды: ${cut.questions.length}`);
assert.strictEqual(cut.questions[1].q, 'Екінші?');
ok('кесілген жауаптан толық элементтер қалпына келеді');

// 6. тырнақшаның ортасында кесілу
const cutString = parseModelJson('{"summary": "Фотосинтез — өсімдіктердің жарық энергиясын қолдан');
assert.strictEqual(cutString.summary, 'Фотосинтез — өсімдіктердің жарық энергиясын қолдан');
ok('жолдың ортасында кесілген жауап');

// 7. мүлдем бұзық — AI_BAD_JSON, status 502
assert.throws(() => parseModelJson('мулдем мәтін, JSON жоқ'), (err) => err.code === 'AI_BAD_JSON' && err.status === 502);
assert.throws(() => parseModelJson(''), (err) => err.code === 'AI_BAD_JSON');
ok('қалпына келмейтін жауап → AI_BAD_JSON (502)');

// 8. үш деңгейлі кірістіру
assert.deepStrictEqual(parseModelJson('{"a": {"b": [{"c": 1}]}}'), { a: { b: [{ c: 1 }] } });
ok('кірістірілген құрылым');

const EXPECTED = 8;
assert.strictEqual(n, EXPECTED, `күтілген ${EXPECTED}, орындалды ${n}`);
console.log(`\nAI JSON OK: ${n}/${EXPECTED} өтті`);
