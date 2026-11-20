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
  const modeSelect = document.getElementById('chatMode');
  const chatList = document.getElementById('chatList');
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

  function formatFormula(value) {
    const subs = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎' };
    const supers = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻' };
    return String(value || '')
      .replace(/\\(?:text|mathrm|operatorname)\{([^{}]*)\}/g, '$1')
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, top, bottom) => `${top.length > 1 ? `(${top})` : top}/${bottom.length > 1 ? `(${bottom})` : bottom}`)
      .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\\(?:left|right|displaystyle|,|;|!|quad|qquad)/g, '')
      .replace(/\\xrightarrow(?:\[[^\]]*\])?\{[^{}]*\}|\\(?:longrightarrow|rightarrow|to)/g, '→')
      .replace(/\\(?:cdot|times)/g, '·')
      .replace(/\\leq/g, '≤').replace(/\\geq/g, '≥').replace(/\\=/g, '=')
      .replace(/\\([%_{}])/g, '$1')
      .replace(/_\{([^{}]+)\}|_([A-Za-z0-9+-])/g, (_, group, one) => Array.from(group || one).map((char) => subs[char] || char).join(''))
      .replace(/\^\{([^{}]+)\}|\^([A-Za-z0-9+-])/g, (_, group, one) => Array.from(group || one).map((char) => supers[char] || char).join(''))
      .replace(/\\[a-zA-Z]+/g, '')
      .replace(/\$/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  // Markdown пен жиі қолданылатын LaTeX-ті қауіпсіз DOM элементтеріне айналдырады.
  function renderText(body, text) {
    body.innerHTML = '';
    const source = String(text || '').replace(/```(?:[a-z]+)?\s*([\s\S]*?)```/gi, '$1');
    source.split('\n').forEach((rawLine) => {
      const line = rawLine.replace(/^\s{0,3}#{1,6}\s*/, '').replace(/^\s*[-*+]\s+/, '• ');
      const p = document.createElement('p');
      const tokens = line.split(/(\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
      tokens.forEach((token) => {
        if (/^(?:\\\[[\s\S]*\\\]|\\\([\s\S]*\\\)|\$\$[\s\S]*\$\$|\$[^$]+\$)$/.test(token)) {
          const code = document.createElement('code');
          code.className = 'formula';
          code.textContent = formatFormula(token.replace(/^\\\[|\\\]$|^\\\(|\\\)$|^\$\$?|\$\$?$|^\$/, ''));
          p.appendChild(code);
          return;
        }
        const content = token.replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1').replace(/`([^`]*)`/g, '$1');
        const cleaned = formatFormula(content)
          .replace(/тек(алымдарды)(қосамыз)/gi, 'тек $1 $2')
          .replace(/қосудәбөлімдерді/gi, 'қосқанда бөлімдерді')
          .replace(/([,;:])(?=\S)/g, '$1 ');
        p.appendChild(document.createTextNode(cleaned));
      });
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
        body: JSON.stringify({ prompt: text, history: chatHistory.slice(0, -1), lang: I18n.lang, mode: modeSelect ? modeSelect.value : 'grade9', chatId: activeChatId })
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
      renderText(thinking.body, answer);
      await refreshChats(activeChatId);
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
    if (!chatList) return;
    const response = await fetch('/api/chats');
    if (!response.ok) return;
    const data = await response.json();
    const chats = data.chats || [];
    if (selectId) activeChatId = selectId;
    else if (!chats.some((chat) => chat.id === activeChatId)) activeChatId = chats[0] ? chats[0].id : '';
    chatList.innerHTML = '';
    chats.forEach((chat) => {
      const row = document.createElement('div');
      row.className = `chat-row${chat.id === activeChatId ? ' is-active' : ''}`;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'chat-item';
      item.textContent = chat.title || 'Жаңа чат';
      item.title = chat.title || 'Жаңа чат';
      item.addEventListener('click', () => openChat(chat.id));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'chat-delete';
      remove.textContent = '×';
      remove.title = 'Чатты өшіру';
      remove.setAttribute('aria-label', `«${chat.title || 'Жаңа чат'}» чатын өшіру`);
      remove.addEventListener('click', async () => {
        if (!window.confirm(`«${chat.title || 'Жаңа чат'}» чатын өшіресіз бе?`)) return;
        const response = await fetch(`/api/chats/${encodeURIComponent(chat.id)}`, { method: 'DELETE' });
        if (!response.ok) return;
        const wasActive = activeChatId === chat.id;
        activeChatId = wasActive ? '' : activeChatId;
        await refreshChats();
        if (!wasActive) return;
        if (activeChatId) return openChat(activeChatId);
        const created = await fetch('/api/chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
        if (created.ok) {
          const data = await created.json();
          greet();
          await refreshChats(data.chat.id);
        } else greet();
      });

      row.append(item, remove);
      chatList.appendChild(row);
    });
  }

  async function openChat(id) {
    if (!id) { greet(); activeChatId = ''; return; }
    const response = await fetch(`/api/chats/${encodeURIComponent(id)}`);
    if (!response.ok) return;
    const data = await response.json();
    activeChatId = id;
    chatHistory = Array.isArray(data.chat.messages) ? data.chat.messages : [];
    messagesEl.innerHTML = '';
    if (chatHistory.length) chatHistory.forEach((item) => bubble(item.role, item.content));
    else greet();
    await refreshChats(id);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      send(input ? input.value : '');
    });
  }

  if (newChatButton) newChatButton.addEventListener('click', async () => {
    const response = await fetch('/api/chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
    if (!response.ok) return;
    const data = await response.json();
    greet();
    await refreshChats(data.chat.id);
  });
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
