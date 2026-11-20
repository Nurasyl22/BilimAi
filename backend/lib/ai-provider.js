'use strict';

/**
 * Нақты AI моделімен байланыс — OpenAI-үйлесімді Chat Completions API.
 *
 * Пайдаланушы басқару панелінде енгізген баптаулар қолданылады:
 *   baseUrl  — мысалы https://api.openai.com/v1 (немесе кез келген үйлесімді прокси);
 *   apiKey   — құпия кілт (дерекқорда шифрланған);
 *   model    — мысалы gpt-4o-mini, deepseek-chat, llama-3.3-70b, qwen-max …
 *
 * Әдіс: SSE streaming қолданылады (stream: true) — жауап құрылған сайын
 * клиентке бірден жеткізіледі. Streaming істемесе — бір блокта қайтарылады.
 * Ешқандай дайын жауаптар мен жасанды алгоритмдер ЖОҚ: модель жауап бермесе,
 * нақты қате хабарламасы қайтарылады.
 */

const secureStore = require('./secure-store');

const REQUEST_TIMEOUT_MS = 120000;
const MAX_TOKENS_DEFAULT = 1024;

/* ------------------------------------------------------------ жөнелту */

function trimBase(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/** baseUrl + /chat/completions. Көп провайдерде /v1 бар; қолданушы өзі жазады. */
function completionsUrl(baseUrl) {
  return `${trimBase(baseUrl)}/chat/completions`;
}

function buildHeaders(apiKey) {
  const headers = {
    'Content-Type': 'application/json'
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
    // кейбір үйлесімді провайдерлер (мыс. Anthropic-проксилер) қосымша күтеді
    headers['x-api-key'] = apiKey;
  }
  return headers;
}

function normalizeMessages(input) {
  const list = Array.isArray(input) ? input : [];
  return list
    .map((m) => ({
      role: ['system', 'user', 'assistant'].includes(String(m && m.role)) ? m.role : 'user',
      content: String((m && m.content) ?? '')
    }))
    .filter((m) => m.content.trim().length > 0);
}

/** Дерекқордағы баптауды нақты қосылым деректеріне айналдырады. */
function resolveCredentials(settings) {
  const baseUrl = trimBase(settings && settings.baseUrl);
  const model = String((settings && settings.model) || '').trim();
  const apiKey = secureStore.decrypt(settings && settings.apiKeyEncrypted);
  return { baseUrl, model, apiKey };
}

function missingFields(settings) {
  const { baseUrl, model, apiKey } = resolveCredentials(settings);
  const missing = [];
  if (!baseUrl) missing.push('baseUrl');
  if (!model) missing.push('model');
  if (!apiKey) missing.push('apiKey');
  return missing;
}

/**
 * Қате жауаптан провайдер хабарламасын алады (әртүрлі провайдерлер
 * әртүрлі форматта қайтарады).
 */
async function extractProviderError(res) {
  const text = await res.text().catch(() => '');
  let detail = '';
  try {
    const json = JSON.parse(text);
    detail =
      (json.error && (json.error.message || json.error.code)) ||
      json.message ||
      json.detail ||
      '';
  } catch {
    detail = text;
  }
  const short = String(detail || '').slice(0, 300).trim();
  return short || `HTTP ${res.status}`;
}

/**
 * Жауап денесін SSE-ден толық мәтінге жинайды. Streaming істемесе
 * (әдеттегі JSON қайтарса) — оны да қолдайды.
 */
async function collectStream(res, onDelta) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line || !line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') {
        return full;
      }
      try {
        const json = JSON.parse(payload);
        const delta =
          json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content;
        if (typeof delta === 'string' && delta) {
          full += delta;
          if (onDelta) onDelta(delta);
        }
      } catch {
        /* жартылай JSON — келесі бөлікте толығады */
      }
    }
  }
  return full;
}

/**
 * Негізгі шақыру. onDelta беріле ме, ағынды клиентке жібереді;
 * берілмесе — толық жауапты Promise қайтарады.
 */
async function chat(settings, messages, options = {}) {
  const { baseUrl, model, apiKey } = resolveCredentials(settings);
  const missing = [];
  if (!baseUrl) missing.push('baseUrl');
  if (!model) missing.push('model');
  if (!apiKey) missing.push('apiKey');
  if (missing.length) {
    const err = new Error(`AI баптаулары толық емес: ${missing.join(', ')}`);
    err.status = 503;
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const onDelta = typeof options.onDelta === 'function' ? options.onDelta : null;
  const body = {
    model,
    messages: normalizeMessages(messages),
    stream: Boolean(onDelta),
    temperature: Number.isFinite(options.temperature) ? options.temperature : 0.6,
    max_tokens: Number.isFinite(options.maxTokens) ? options.maxTokens : MAX_TOKENS_DEFAULT
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(completionsUrl(baseUrl), {
      method: 'POST',
      headers: buildHeaders(apiKey),
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (err) {
    clearTimeout(timer);
    const wrapped = new Error(
      err.name === 'AbortError'
        ? 'AI провайдер жауап бермеді (timeout).'
        : `AI провайдеріне қосылу мүмкін болмады: ${err.message}`
    );
    wrapped.status = 502;
    wrapped.code = 'AI_UNREACHABLE';
    throw wrapped;
  }

  clearTimeout(timer);

  if (!res.ok) {
    const detail = await extractProviderError(res);
    const err = new Error(`AI провайдер қатесі (HTTP ${res.status}): ${detail}`);
    err.status = res.status === 401 || res.status === 403 ? 502 : res.status === 429 ? 429 : 502;
    err.code = 'AI_PROVIDER_ERROR';
    throw err;
  }

  const contentType = String(res.headers.get('content-type') || '');
  const looksLikeSse = contentType.includes('event-stream') || Boolean(onDelta);

  if (looksLikeSse && res.body && typeof res.body.getReader === 'function') {
    const full = await collectStream(res, onDelta);
    if (full.trim()) return full;
    // кейбір проксилер SSE-мен бос ағын қайтаруы мүмкін — әдеттегі жауапты күтеміз
  }

  const json = await res.json().catch(() => null);
  const content =
    json &&
    json.choices &&
    json.choices[0] &&
    json.choices[0].message &&
    typeof json.choices[0].message.content === 'string'
      ? json.choices[0].message.content
      : '';
  if (!content.trim()) {
    const err = new Error('AI провайдер бос жауап қайтарды.');
    err.status = 502;
    err.code = 'AI_EMPTY_RESPONSE';
    throw err;
  }
  return content;
}

/** Баптаулардың жарамдылығын тексеру — шағын тест сұранысы. */
async function testConnection(settings) {
  const reply = await chat(settings, [{ role: 'user', content: 'ping' }], {
    maxTokens: 8,
    temperature: 0
  });
  return { ok: true, reply: String(reply).slice(0, 80) };
}

module.exports = {
  chat,
  testConnection,
  missingFields,
  resolveCredentials,
  completionsUrl
};
