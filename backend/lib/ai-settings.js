'use strict';

/**
 * AI баптаулары — дерекқордағы (app_state) бір объект.
 *
 *   db.aiSettings = {
 *     baseUrl, model, systemPrompt, temperature, maxTokens,
 *     apiKeyEncrypted,   // AES-256-GCM: «v1:iv:tag:...»
 *     updatedAt, updatedBy
 *   }
 *
 * Кілт тек шифрланып сақталады; клиентке тек «hasApiKey» + соңғы 4 таңба.
 * Дерекқор толық көшірме болғандықтан бөлек кесте керек емес — normalize()
 * жаңа өрісті ескі дерекқорға өзі қосады.
 */

const secureStore = require('./secure-store');

function defaultSettings() {
  return {
    baseUrl: '',
    model: '',
    systemPrompt:
      'Сен — BilimAI платформасының мұғалімісің. Оқушыға көмек бересің: ' +
      'жауапты қазақ тілінде, қарапайым тілмен, мысалдармен түсіндір. ' +
      'Жауап дұрыс, нақты және қысқа болсын.',
    temperature: 0.6,
    maxTokens: 1024,
    apiKeyEncrypted: '',
    updatedAt: null,
    updatedBy: null
  };
}

/** Дерекқордағы нысанды қалыпқа келтіреді (ескі/жартылай дереккормен де істейді). */
function normalize(raw) {
  const base = defaultSettings();
  const safe = raw && typeof raw === 'object' ? raw : {};
  const temp = Number(safe.temperature);
  const tokens = Number(safe.maxTokens);
  return {
    baseUrl: String(safe.baseUrl || base.baseUrl).trim(),
    model: String(safe.model || base.model).trim(),
    systemPrompt: String(
      safe.systemPrompt !== undefined && safe.systemPrompt !== null
        ? safe.systemPrompt
        : base.systemPrompt
    ),
    temperature: Number.isFinite(temp) ? Math.min(2, Math.max(0, temp)) : base.temperature,
    maxTokens: Number.isFinite(tokens) ? Math.min(8000, Math.max(64, Math.round(tokens))) : base.maxTokens,
    apiKeyEncrypted: String(safe.apiKeyEncrypted || ''),
    updatedAt: safe.updatedAt || null,
    updatedBy: safe.updatedBy || null
  };
}

function get(db) {
  return normalize(db && db.aiSettings);
}

/**
 * Патч қолданады. Ережелер:
 *   apiKey — жол келсе: бос емес → жаңарту, бос → өшіру;
 *            өріс мүлде келмесе — ескі шифрланған кілт сақталады.
 */
async function update(db, patch, actor) {
  const current = get(db);
  const next = normalize({ ...current });

  if (patch.baseUrl !== undefined) next.baseUrl = String(patch.baseUrl).trim();
  if (patch.model !== undefined) next.model = String(patch.model).trim();
  if (patch.systemPrompt !== undefined) next.systemPrompt = String(patch.systemPrompt);
  if (patch.temperature !== undefined) {
    const temp = Number(patch.temperature);
    if (Number.isFinite(temp)) next.temperature = Math.min(2, Math.max(0, temp));
  }
  if (patch.maxTokens !== undefined) {
    const tokens = Number(patch.maxTokens);
    if (Number.isFinite(tokens)) next.maxTokens = Math.min(8000, Math.max(64, Math.round(tokens)));
  }

  if (patch.apiKey !== undefined) {
    const raw = String(patch.apiKey).trim();
    next.apiKeyEncrypted = raw ? secureStore.encrypt(raw) : '';
  }

  next.updatedAt = new Date().toISOString();
  next.updatedBy = actor ? actor.id : null;

  db.aiSettings = next;
  return next;
}

/** Клиентке қайтарылатын қауіпсіз көрініс — кілт ешқашан кірмейді. */
function publicView(settings) {
  const apiKey = secureStore.decrypt(settings.apiKeyEncrypted);
  return {
    baseUrl: settings.baseUrl,
    model: settings.model,
    systemPrompt: settings.systemPrompt,
    temperature: settings.temperature,
    maxTokens: settings.maxTokens,
    hasApiKey: Boolean(apiKey),
    apiKeyHint: apiKey ? secureStore.maskKey(apiKey) : '',
    updatedAt: settings.updatedAt,
    updatedBy: settings.updatedBy
  };
}

module.exports = { defaultSettings, normalize, get, update, publicView };
