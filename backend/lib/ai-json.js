'use strict';

/** Модель мәтінінен бір JSON объектісін қауіпсіз түрде бөліп алады. */
function extractJsonObject(input) {
  const text = String(input || '').trim();
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (start === -1) {
      if (char === '{') {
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
    else if (char === '{') depth += 1;
    else if (char === '}' && --depth === 0) return text.slice(start, i + 1);
  }
  return start === -1 ? text : text.slice(start);
}

/** JSON ішіндегі комментарий мен соңғы үтірді тек жолдан тыс кезде түзетеді. */
function normalizeJsonSyntax(input) {
  let output = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    const next = input[i + 1];
    if (inString) {
      output += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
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

function parseModelJson(input) {
  const candidate = extractJsonObject(input);
  try {
    return JSON.parse(candidate);
  } catch (firstError) {
    try {
      return JSON.parse(normalizeJsonSyntax(candidate));
    } catch {
      const error = new Error('Модель жауабы JSON форматына сай емес. Қайталап көріңіз.');
      error.code = 'AI_BAD_JSON';
      error.status = 502;
      error.cause = firstError;
      throw error;
    }
  }
}

module.exports = { parseModelJson };
