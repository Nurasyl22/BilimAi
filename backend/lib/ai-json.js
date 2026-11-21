'use strict';

/**
 * Модель жауабынан JSON бөліп алу, тазалау және қалпына келтіру.
 *
 * Модельдер JSON-ды әрқилы бұзады:
 *   • ```json қоршауы мен алдындағы/соңындағы мәтін;
 *   • // және /* *\/ түсініктемелер, соңғы элементтен кейінгі үтір;
 *   • жол ішіндегі шикі таңбажолдар (жарамды JSON-да болмайды);
 *   • max_tokens шегіне жетіп, жауаптың ортасында кесілуі.
 *
 * Соңғы жағдай — ең жиі кездесетіні. Мұнда кесілу нүктесі талданады:
 * егер жауап массив элементінің (сұрақтың) ішінде үзілсе, сол жартылай
 * элемент алынып тасталады, ал қалған ашық жақшалар жабылады. Сөйтіп
 * толық жазылған сұрақтар жоғалмайды.
 */

/** Мәтіннен теңгерімді бірінші JSON объектісін (немесе массивін) кесіп алады. */
function extractJsonObject(input) {
  const text = String(input || '').replace(/^\uFEFF/, '').trim();
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (start === -1) {
      if (char === '{' || char === '[') {
        start = i;
        depth = 1;
      }
      continue;
    }
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{' || char === '[') depth += 1;
    else if (char === '}' || char === ']') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return start === -1 ? text : text.slice(start);
}

/**
 * JSON синтаксисін тазалайды: комментарийлер, соңғы үтір және жол ішіндегі
 * шикі басқару таңбаларын түзетеді. Жолдың ІШІНДЕГІ `//` (мыс. сілтемеде)
 * бүлінбейді — тек жолдан тыс комментарий жойылады.
 */
function normalizeJsonSyntax(input) {
  let output = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    const next = input[i + 1];
    if (inString) {
      if (escaped) {
        output += char;
        escaped = false;
      } else if (char === '\\') {
        output += char;
        escaped = true;
      } else if (char === '"') {
        output += char;
        inString = false;
      } else if (char === '\n') {
        output += '\\n';
      } else if (char === '\r') {
        output += '\\r';
      } else if (char === '\t') {
        output += '\\t';
      } else {
        output += char;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      output += char;
    } else if (char === '/' && next === '/') {
      while (i < input.length && input[i] !== '\n') i += 1;
      output += '\n';
    } else if (char === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i += 1;
      i += 1;
    } else {
      output += char;
    }
  }
  return output.replace(/,\s*([}\]])/g, '$1').trim();
}

/**
 * Мәтіннің соңында ашық қалған құрылымдарды талдайды.
 * Қайтарады: ашық контейнерлер жинағы (ішінен тысқа қарай) және т.б.
 */
function analyzeTruncation(input) {
  const text = String(input || '');
  const stack = []; // { type: '{' | '[', start: number }
  let inString = false;
  let escaped = false;
  let stringStart = -1;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      stringStart = i;
    } else if (char === '{' || char === '[') {
      stack.push({ type: char, start: i });
    } else if ((char === '}' || char === ']') && stack.length) {
      stack.pop();
    }
  }
  return { stack, inString, stringStart, text };
}

/**
 * Кесілген мәтіннің ашық қалған тырнақшасын, жақшаларын жабады.
 * Жарамды JSON болмаса — null қайтарады.
 */
function closeTruncated(input) {
  const text = String(input || '');
  if (!text.trim()) return null;
  const { stack, inString } = analyzeTruncation(text);
  let out = text;
  if (inString) {
    // Жартылай қалған escape тізбегін алып тастаймыз, содан соң тырнақшаны жабамыз.
    if (/(^|[^\\])\\[\\"nrtbfu]?$/.test(out)) out = out.replace(/\\[\\"nrtbfu]?$/, '');
    out += '"';
  }
  out = out.replace(/[\s,]+$/, '');
  const closers = stack.map((entry) => (entry.type === '{' ? '}' : ']')).reverse().join('');
  out += closers;
  return out.trim() || null;
}

/**
 * Кесілу нүктесі массив элементінің (мысалы, бір сұрақтың) ішінде болса,
 * сол элементтің басын қайтарады — оны алып тастап, қалғанын сақтаймыз.
 */
function incompleteElementStart(text) {
  const { stack } = analyzeTruncation(text);
  // Ішінен тысқа қарай жүріп, ата-контейнері массив болатын бірінші
  // объектіні табамыз — дәл сол элемент жартылай жазылған.
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const entry = stack[i];
    const parent = stack[i - 1];
    if (entry.type === '{' && parent && parent.type === '[') return entry.start;
  }
  return -1;
}

/** Кесілген жауаптың ықтимал түзетулерін ретімен қайтарады. */
function repairCandidates(input) {
  const text = String(input || '');
  const candidates = [];

  // 1) Жартылай жазылған массив элементі болса — оны алып тастаймыз.
  const cutAt = incompleteElementStart(text);
  if (cutAt > 0) {
    const head = text.slice(0, cutAt).replace(/[\s,]+$/, '');
    const closedHead = closeTruncated(head);
    if (closedHead) candidates.push(closedHead);
  }

  // 2) Тек ашық жақшаларды жабу.
  const closed = closeTruncated(text);
  if (closed) candidates.push(closed);

  // 3) Соңғы элементті біртіндеп алып тастау (жалпыға бірдей сақтандыру).
  let body = text.trim();
  for (let round = 0; round < 16 && body; round += 1) {
    const cut = body.lastIndexOf(',');
    if (cut < 0) break;
    body = body.slice(0, cut).trimEnd();
    if (!body || body.endsWith(':') || body.endsWith('[') || body.endsWith('{')) break;
    const next = closeTruncated(body);
    if (next) candidates.push(next);
  }
  return candidates;
}

function badJsonError(cause) {
  const error = new Error('Модель жауабы JSON форматына сай емес. Қайталап көріңіз.');
  error.code = 'AI_BAD_JSON';
  error.status = 502;
  if (cause) error.cause = cause;
  return error;
}

/** Барлық әдістерді ретімен қолданып, бірінші жарамды нәтижені қайтарады. */
function parseModelJson(input) {
  const candidate = extractJsonObject(input);
  let firstError = null;
  const attempts = [candidate, normalizeJsonSyntax(candidate)];
  for (const repaired of repairCandidates(candidate)) {
    attempts.push(repaired, normalizeJsonSyntax(repaired));
  }
  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt);
    } catch (err) {
      if (!firstError) firstError = err;
    }
  }
  throw badJsonError(firstError);
}

module.exports = { parseModelJson, extractJsonObject, normalizeJsonSyntax, closeTruncated };
