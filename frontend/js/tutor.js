'use strict';

/**
 * AI мұғалім беті — жауаптар нақты таңдалған AI моделінен келеді.
 *
 * Сұрақ → POST /api/ai/chat → сервер таңдалған модельге (Base URL + API Key +
 * Model) жібереді → жауап SSE ағынымен қайтады → хабарлама нақты уақытта толады.
 *
 * Дайын жауаптар мен жергілікті «білім базасы» ЖОҚ: модель жауап бермесе —
 * нақты қате хабарламасы көрсетіледі.
 */

(function () {
  const messagesEl = document.getElementById('chatMessages');
  const form = document.getElementById('chatForm');
  const input = document.getElementById('chatInput');
  const suggestions = document.getElementById('chatSuggestions');
  const chatPicker = document.getElementById('chatPicker');
  const newChatButton = document.getElementById('newChat');

  let chatHistory = []; // { role, content } — сервер 12 хабарламаға дейін жібереді
  let activeChatId = '';

  /* --------------------------------------------------------- көмекші */
  function copy() {
    return {
      greet: I18n.t('hello'),
      thinking: I18n.t('tutor.thinking'),
      error: I18n.t('tutor.error')
    };
  }

  function bubble(role, text) {
    const wrapper = document.createElement('div');
    wrapper.className = `message ${role}`;

    const avatar = document.createElement('span');
    avatar.className = 'msg-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = role === 'assistant' ? '🤖' : (Shell.user ? Shell.user.initials : 'Мен');

    const body = document.createElement('div');
    body.className = 'msg-bubble';
    renderText(body, text);

    wrapper.appendChild(avatar);
    wrapper.appendChild(body);
    messagesEl.appendChild(wrapper);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return { wrapper, body };
  }

  // Markdown таңбаларын алып, теңдеулерді қауіпті HTML қолданбай жеке көрсетеді.
  function renderText(body, text) {
    body.innerHTML = '';
    String(text || '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/^#{1,6}\s*/gm, '').split('\n').forEach((line) => {
      const p = document.createElement('p');
      const formula = line.match(/^(?:\\\[([\s\S]*)\\\]|\\\((.*)\\\)|\$\$([\s\S]*)\$\$|\$([^$]+)\$)$/);
      if (formula) {
        const code = document.createElement('code');
        code.className = 'formula';
        code.textContent = formula[1] || formula[2] || formula[3] || formula[4] || '';
        p.appendChild(code);
      } else p.textContent = line.replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, '$1').replace(/\\rightarrow/g, '→').replace(/\\times/g, '×');
      body.appendChild(p);
    });
  }

  /** Ағымдағы жауап көпіршігіне жаңа фрагмент қосады (SSE дельтасы). */
  function appendToBubble(bubbleRef, delta) {
    const last = bubbleRef.body.lastElementChild;
    if (last) {
      last.textContent += delta;
    } else {
      const p = document.createElement('p');
      p.textContent = delta;
      bubbleRef.body.appendChild(p);
    }
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function setBubbleText(bubbleRef, text) {
    bubbleRef.body.innerHTML = '';
    text.split('\n').forEach((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      bubbleRef.body.appendChild(p);
    });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  /* ------------------------------------------------------- жіберу */
  function setBusy(busy) {
    const sendBtn = document.getElementById('chatSend');
    if (sendBtn) sendBtn.disabled = busy;
    if (input) input.disabled = busy;
  }

  async function send(question) {
    const text = String(question || '').trim();
    if (!text) return;

    bubble('user', text);
    if (input) input.value = '';

    const thinking = bubble('assistant', copy().thinking);
    thinking.wrapper.classList.add('is-thinking');

    setBusy(true);
    chatHistory.push({ role: 'user', content: text });

    let started = false;
    let answer = '';

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: text, history: chatHistory.slice(0, -1), lang: I18n.lang, chatId: activeChatId })
      });

      if (!res.ok) {
        let msg = copy().error;
        try {
          const data = await res.json();
          if (data && data.error) msg = data.error;
        } catch {
          /* html жауап */
        }
        throw new Error(msg);
      }

      // SSE ағынын оқимыз
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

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
          if (!payload || payload === '[DONE]') continue;
          let event;
          try {
            event = JSON.parse(payload);
          } catch {
            continue;
          }
          if (event.type === 'delta' && event.delta) {
            if (!started) {
              started = true;
              thinking.wrapper.classList.remove('is-thinking');
              thinking.body.innerHTML = '';
            }
            answer += event.delta;
            appendToBubble(thinking, event.delta);
          } else if (event.type === 'error') {
            throw new Error(event.error || copy().error);
          }
        }
      }

      if (!answer.trim()) {
        throw new Error(copy().error);
      }

      chatHistory.push({ role: 'assistant', content: answer });
      if (chatHistory.length > 24) chatHistory = chatHistory.slice(-24);
    } catch (err) {
      thinking.wrapper.classList.remove('is-thinking');
      setBubbleText(thinking, `⚠ ${err.message || copy().error}`);
      // сәтсіз сұрақты тарихтан алып тастаймыз — қайталап көрсең, таза жіберіледі
      chatHistory = chatHistory.filter((m) => m !== chatHistory[chatHistory.length - 1] || m.role !== 'user');
      if (chatHistory.length && chatHistory[chatHistory.length - 1].role === 'user') chatHistory.pop();
    } finally {
      setBusy(false);
      if (input) input.focus();
    }
  }

  /* ------------------------------------------------- бастапқы хабарлама */
  function greet() {
    messagesEl.innerHTML = '';
    bubble(
      'assistant',
      'Сәлем! Мен BilimAI мұғалімімін.\nҚай тақырып түсініксіз болса, сол туралы сұра — қарапайым тілмен, мысалдармен түсіндіремін.'
    );
    chatHistory = [];
  }

  async function refreshChats(selectId) {
    if (!chatPicker) return;
    const response = await fetch('/api/chats');
    if (!response.ok) return;
    const data = await response.json();
    chatPicker.innerHTML = '';
    (data.chats || []).forEach((chat) => {
      const option = document.createElement('option');
      option.value = chat.id;
      option.textContent = chat.title || 'Жаңа чат';
      chatPicker.appendChild(option);
    });
    if (selectId) chatPicker.value = selectId;
    activeChatId = chatPicker.value || '';
  }

  async function openChat(id) {
    if (!id) { greet(); activeChatId = ''; return; }
    const response = await fetch(`/api/chats/${encodeURIComponent(id)}`);
    if (!response.ok) return;
    const data = await response.json();
    activeChatId = id;
    chatHistory = Array.isArray(data.chat.messages) ? data.chat.messages : [];
    messagesEl.innerHTML = '';
    chatHistory.forEach((item) => bubble(item.role, item.content));
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      send(input ? input.value : '');
    });
  }

  if (suggestions) {
    suggestions.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-question]');
      if (!chip) return;
      send(chip.getAttribute('data-question'));
    });
  }

  if (newChatButton) newChatButton.addEventListener('click', async () => {
    const response = await fetch('/api/chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
    if (!response.ok) return;
    const data = await response.json();
    greet();
    await refreshChats(data.chat.id);
  });
  if (chatPicker) chatPicker.addEventListener('change', () => openChat(chatPicker.value));

  /* ---------------------------------------------------------- boot */
  (async function boot() {
    const session = await Shell.init('tutor');
    if (!session) return;

    await refreshChats();
    if (!activeChatId) {
      const response = await fetch('/api/chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      if (response.ok) { const data = await response.json(); await refreshChats(data.chat.id); greet(); }
      else greet();
    } else await openChat(activeChatId);
    Shell.onRefresh = () => openChat(activeChatId);

    if (input) input.focus();
  })();
})();
