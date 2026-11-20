'use strict';

/**
 * AI баптаулары — ТЕК орта айнымалылардан (env) оқылады.
 *
 *   AI_BASE_URL        — OpenAI-үйлесімді негізгі сілтеме (мыс. https://api.openai.com/v1)
 *   AI_MODEL           — модель ID (мыс. gpt-4o-mini, deepseek-chat)
 *   AI_API_KEY         — құпия кілт
 *   AI_SYSTEM_PROMPT   — (міндетті емес) жүйелік промпт; болмаса әдепкі мұғалім промпты
 *   AI_TEMPERATURE     — (міндетті емес) 0–2, әдепкі 0.6
 *   AI_MAX_TOKENS      — (міндетті емес) 64–8000, әдепкі 1024
 *
 * Бұрынғы дерекқордағы/беттегі «AI баптаулары» ұғымы алынып тасталды:
 * модель мен кілтті тек сервердің Environment бөлімі анықтайды.
 */

const DEFAULT_SYSTEM_PROMPT =
  'Сен — BilimAI платформасының мұғалімісің. Оқушыға көмек бересің: ' +
  'жауапты қазақ тілінде, қарапайым тілмен, мысалдармен түсіндір. ' +
  'Жауап дұрыс, нақты және қысқа болсын.';

function envStr(name) {
  return String(process.env[name] || '').trim();
}

function envNumber(name, fallback, min, max) {
  const text = envStr(name);
  // Орнатылмаған айнымалы — бос жол. `Number('')` нөл қайтарады, сондықтан
  // бос мәнді бөлек тексермесек әдепкі мән (0.6) ешқашан қолданылмайды.
  if (!text) return fallback;
  const raw = Number(text);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

function defaultSettings() {
  return {
    baseUrl: '',
    model: '',
    apiKey: '',
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    temperature: 0.6,
    maxTokens: 1024
  };
}

/** Ағымдағы баптаулар — әр шақыруда env-ден оқылады (өзгерсе бірден күшінде). */
function get() {
  const base = defaultSettings();
  const systemPrompt = String(process.env.AI_SYSTEM_PROMPT || '').trim();
  return {
    baseUrl: envStr('AI_BASE_URL'),
    model: envStr('AI_MODEL'),
    apiKey: envStr('AI_API_KEY'),
    systemPrompt: systemPrompt || base.systemPrompt,
    temperature: envNumber('AI_TEMPERATURE', base.temperature, 0, 2),
    maxTokens: Math.round(envNumber('AI_MAX_TOKENS', base.maxTokens, 64, 8000))
  };
}

/** Жүйелік промпт — ai.js-тегі чат хабарламалары үшін. */
function systemPrompt(settings) {
  const s = settings || get();
  return s.systemPrompt || DEFAULT_SYSTEM_PROMPT;
}

module.exports = { defaultSettings, get, systemPrompt, DEFAULT_SYSTEM_PROMPT };
