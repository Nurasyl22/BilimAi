'use strict';

/**
 * AI баптаулары беті — тек әкімшіге.
 *
 *  • GET  /api/ai/settings — ағымдағы баптаулар (кілтсіз, соңғы 4 таңба хинт);
 *  • PATCH /api/ai/settings — сақтау (apiKey бос емес → жаңарту, бос → өшіру,
 *    өріс жоқ → ескі кілт қалады);
 *  • POST /api/ai/test — провайдермен нақты ping.
 */

(function () {
  const form = document.getElementById('aiForm');
  const baseUrlEl = document.getElementById('aiBaseUrl');
  const modelEl = document.getElementById('aiModel');
  const apiKeyEl = document.getElementById('aiApiKey');
  const keyHintEl = document.getElementById('aiKeyHint');
  const keyToggleEl = document.getElementById('aiKeyToggle');
  const temperatureEl = document.getElementById('aiTemperature');
  const maxTokensEl = document.getElementById('aiMaxTokens');
  const systemPromptEl = document.getElementById('aiSystemPrompt');
  const saveBtn = document.getElementById('aiSave');
  const testBtn = document.getElementById('aiTest');
  const msgEl = document.getElementById('aiMsg');
  const badgeEl = document.getElementById('aiStatusBadge');
  const calloutEl = document.getElementById('aiNotConfigured');

  let savedKeyHint = '';

  function setMsg(text, kind) {
    if (!msgEl) return;
    msgEl.textContent = text || '';
    msgEl.classList.remove('is-error', 'is-ok');
    if (kind === 'error') msgEl.classList.add('is-error');
    if (kind === 'ok') msgEl.classList.add('is-ok');
  }

  function updateBadge(settings) {
    if (!badgeEl) return;
    const missing =
      !settings.baseUrl.trim() || !settings.model.trim() || !settings.hasApiKey;
    badgeEl.textContent = missing ? I18n.t('ai.status.incomplete') : I18n.t('ai.status.ready');
    badgeEl.className = `badge ${missing ? 'badge-orange' : 'badge-green'}`;
    if (calloutEl) calloutEl.hidden = !missing;
  }

  function updateKeyHint(hasKey, hint) {
    if (!keyHintEl) return;
    keyHintEl.textContent = hasKey
      ? `${I18n.t('ai.field.keySaved')} ${hint}`
      : I18n.t('ai.field.keyEmpty');
  }

  function fill(settings) {
    if (baseUrlEl) baseUrlEl.value = settings.baseUrl || '';
    if (modelEl) modelEl.value = settings.model || '';
    if (temperatureEl) temperatureEl.value = settings.temperature;
    if (maxTokensEl) maxTokensEl.value = settings.maxTokens;
    if (systemPromptEl) systemPromptEl.value = settings.systemPrompt || '';
    if (apiKeyEl) {
      apiKeyEl.value = '';
      apiKeyEl.type = 'password';
    }
    savedKeyHint = settings.apiKeyHint || '';
    updateKeyHint(settings.hasApiKey, settings.apiKeyHint);
    updateBadge(settings);
  }

  /* -------------------------------------------------- оқу */
  async function load() {
    try {
      const data = await API.aiSettings();
      fill(data.settings);
    } catch (err) {
      setMsg(err.message || I18n.t('tutor.error'), 'error');
    }
  }

  /* -------------------------------------------------- сақтау */
  async function save(event) {
    if (event) event.preventDefault();
    setMsg('');

    const payload = {
      baseUrl: baseUrlEl ? baseUrlEl.value.trim() : '',
      model: modelEl ? modelEl.value.trim() : '',
      temperature: Number(temperatureEl ? temperatureEl.value : 0.6),
      maxTokens: Number(maxTokensEl ? maxTokensEl.value : 1024),
      systemPrompt: systemPromptEl ? systemPromptEl.value : ''
    };
    // Кілт өрісі толтырылса — жаңарту; бос қалса — ескі кілт сақталады.
    const keyTyped = apiKeyEl ? apiKeyEl.value.trim() : '';
    if (keyTyped) payload.apiKey = keyTyped;

    if (saveBtn) saveBtn.disabled = true;
    try {
      const data = await API.saveAiSettings(payload);
      fill(data.settings);
      setMsg(I18n.t('ai.saved'), 'ok');
    } catch (err) {
      setMsg(err.message || I18n.t('tutor.error'), 'error');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  /* -------------------------------------------------- байланыс тесті */
  async function test() {
    setMsg(I18n.t('ai.test.running'));
    if (testBtn) testBtn.disabled = true;
    try {
      const data = await API.testAi();
      setMsg(`${I18n.t('ai.test.ok')} ${data.reply ? `«${data.reply}»` : ''}`.trim(), 'ok');
    } catch (err) {
      setMsg(err.message || I18n.t('tutor.error'), 'error');
    } finally {
      if (testBtn) testBtn.disabled = false;
    }
  }

  /* -------------------------------------------------- көрсету/жасыру */
  function bind() {
    if (form) form.addEventListener('submit', save);
    if (testBtn) testBtn.addEventListener('click', test);
    if (keyToggleEl && apiKeyEl) {
      keyToggleEl.addEventListener('click', () => {
        apiKeyEl.type = apiKeyEl.type === 'password' ? 'text' : 'password';
      });
    }
  }

  /* ---------------------------------------------------------- boot */
  (async function boot() {
    const session = await Shell.init('aisettings');
    if (!session) return;

    // бет тек әкімші email-іне: сервер шешеді (isAdmin), басқаларды басты бетке жібереміз
    if (!session.isAdmin) {
      location.replace('dashboard.html');
      return;
    }

    Shell.onRefresh = () => {
      if (keyHintEl) updateKeyHint(Boolean(savedKeyHint), savedKeyHint);
    };

    bind();
    await load();
  })();
})();
