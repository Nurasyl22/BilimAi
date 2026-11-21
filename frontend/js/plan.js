'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const dateInput = $('planDate');
  let tasks = [];
  let filter = 'all';
  let saving = Promise.resolve();
  let timerSeconds = 25 * 60;
  let remaining = timerSeconds;
  let timer = null;
  let timerRunning = false;
  let timerEndsAt = 0;
  const TIMER_STORAGE_KEY = 'bilimai_focus_timer_v1';

  function localDate(date) {
    const d = date || new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function message(text, kind) {
    const el = $('planMessage');
    el.textContent = text || '';
    el.className = `message-box${kind ? ` is-${kind}` : ''}`;
  }

  function save() {
    const date = dateInput.value;
    saving = saving.then(() => API.savePlan(date, tasks.map(({ id, title, subject, minutes, priority, done }) => ({ id, title, subject, minutes, priority, done }))));
    saving.then(() => message('Жоспар сақталды.', 'ok')).catch((err) => message(err.message || 'Жоспарды сақтау мүмкін болмады.', 'error'));
    render();
  }

  function taskMarkup(task) {
    const safe = UiKit.escapeHtml;
    const priority = task.priority === 'high' ? 'Маңызды' : task.priority === 'low' ? 'Қосымша' : 'Қалыпты';
    return `<article class="plan-task${task.done ? ' is-done' : ''}" data-id="${safe(task.id)}">
      <button class="task-check" type="button" data-action="toggle" aria-label="${task.done ? 'Қайта ашу' : 'Аяқталды'}" aria-pressed="${task.done}">${task.done ? '✓' : ''}</button>
      <div class="task-main"><strong>${safe(task.title)}</strong><div class="task-meta"><span>${safe(task.subject === 'general' ? 'Жалпы пән' : task.subject)}</span><span>${task.minutes} мин</span><span class="priority-${task.priority}">${priority}</span></div></div>
      <button class="task-focus" type="button" data-action="focus" title="Осы тапсырмаға фокус жасау">◷</button>
      <button class="task-delete" type="button" data-action="delete" aria-label="Тапсырманы өшіру">×</button>
    </article>`;
  }

  function render() {
    const visible = tasks.filter((task) => filter === 'all' || (filter === 'done' ? task.done : !task.done));
    $('planTasks').innerHTML = visible.length ? visible.map(taskMarkup).join('') : `<div class="plan-empty"><span>✦</span><strong>${tasks.length ? 'Бұл сүзгіде тапсырма жоқ' : 'Күніңе шағын мақсат қос'}</strong><p>${tasks.length ? 'Басқа сүзгіні таңдап көр.' : 'Алғашқы қадамыңды жоспарлау үшін төмендегі өрісті толтыр.'}</p></div>`;
    const done = tasks.filter((task) => task.done).length;
    const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
    $('planPercent').textContent = `${percent}%`;
    $('planRing').style.setProperty('--plan-progress', `${percent}%`);
    $('planDoneCount').textContent = `${done} / ${tasks.length}`;
    const minutes = tasks.reduce((sum, task) => sum + (task.done ? 0 : task.minutes), 0);
    $('planMinutes').textContent = `${minutes} мин`;
    $('planStreak').textContent = tasks.length ? (done === tasks.length ? 'Керемет аяқтадың!' : `${tasks.length - done} қадам қалды`) : 'Бастауға дайынсың';
  }

  async function load() {
    try {
      const response = await API.getPlan(dateInput.value);
      tasks = Array.isArray(response.tasks) ? response.tasks : [];
      render();
      message('', '');
    } catch (err) {
      tasks = [];
      render();
      message(err.message || 'Жоспар жүктелмеді.', 'error');
    }
  }

  $('planForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const title = $('planTitle').value.trim();
    if (!title) return;
    if (tasks.length >= 40) return message('Бір күнге ең көбі 40 тапсырма қоса аласың.', 'error');
    tasks.push({ id: crypto.randomUUID(), title, subject: $('planSubject').value, minutes: Number($('planDuration').value), priority: $('planPriority').value, done: false });
    $('planTitle').value = '';
    save();
    $('planTitle').focus();
  });

  $('planTasks').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const item = button.closest('[data-id]');
    const task = tasks.find((entry) => entry.id === item.dataset.id);
    if (!task) return;
    if (button.dataset.action === 'toggle') task.done = !task.done;
    if (button.dataset.action === 'delete') tasks = tasks.filter((entry) => entry.id !== task.id);
    if (button.dataset.action === 'focus') selectPreset(task.minutes);
    if (button.dataset.action !== 'focus') save();
  });

  document.querySelectorAll('.plan-filter').forEach((button) => button.addEventListener('click', () => {
    filter = button.dataset.filter;
    document.querySelectorAll('.plan-filter').forEach((item) => item.classList.toggle('active', item === button));
    render();
  }));
  dateInput.addEventListener('change', load);

  function paintTimer() {
    $('focusClock').textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
    $('focusBar').style.width = `${Math.max(0, Math.min(100, (1 - remaining / timerSeconds) * 100))}%`;
    $('focusStart').textContent = timerRunning ? 'Үзіліс' : remaining === 0 ? 'Қайта бастау' : remaining < timerSeconds ? 'Жалғастыру' : 'Бастау';
    document.querySelectorAll('.focus-presets button').forEach((button) => button.classList.toggle('active', Number(button.dataset.minutes) * 60 === timerSeconds));
  }

  function saveTimer() {
    try {
      localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify({ duration: timerSeconds, remaining, running: timerRunning, endsAt: timerRunning ? timerEndsAt : 0 }));
    } catch { /* localStorage өшірулі болса, таймер осы бетте жұмысын жалғастырады */ }
  }

  function syncTimer() {
    if (timerRunning) {
      remaining = Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000));
      if (remaining === 0) {
        timerRunning = false;
        timerEndsAt = 0;
        clearInterval(timer);
        timer = null;
        saveTimer();
      }
    }
    paintTimer();
  }

  function restoreTimer() {
    try {
      const saved = JSON.parse(localStorage.getItem(TIMER_STORAGE_KEY) || 'null');
      if (!saved || !Number.isFinite(Number(saved.duration)) || Number(saved.duration) < 5 * 60 || Number(saved.duration) > 240 * 60) return;
      timerSeconds = Math.round(Number(saved.duration));
      timerRunning = saved.running === true && Number.isFinite(Number(saved.endsAt));
      timerEndsAt = timerRunning ? Number(saved.endsAt) : 0;
      remaining = timerRunning ? Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000)) : Math.max(0, Math.min(timerSeconds, Math.round(Number(saved.remaining) || 0)));
      if (timerRunning && remaining === 0) {
        timerRunning = false;
        timerEndsAt = 0;
      }
      if (timerRunning) timer = setInterval(syncTimer, 1000);
      saveTimer();
    } catch { /* сақталған таймер дерегі бұзылса, әдепкі мән қалады */ }
  }

  function selectPreset(minutes) {
    clearInterval(timer);
    timer = null;
    timerSeconds = Number(minutes) * 60;
    remaining = timerSeconds;
    timerRunning = false;
    timerEndsAt = 0;
    saveTimer();
    paintTimer();
  }
  $('focusStart').addEventListener('click', () => {
    if (timerRunning) {
      syncTimer();
      if (!timerRunning) return;
      clearInterval(timer);
      timer = null;
      timerRunning = false;
      timerEndsAt = 0;
      saveTimer();
      paintTimer();
      return;
    }
    if (remaining <= 0) remaining = timerSeconds;
    timerRunning = true;
    timerEndsAt = Date.now() + remaining * 1000;
    saveTimer();
    clearInterval(timer);
    timer = setInterval(syncTimer, 1000);
    paintTimer();
  });
  $('focusReset').addEventListener('click', () => selectPreset(timerSeconds / 60));
  document.querySelectorAll('.focus-presets button').forEach((button) => button.addEventListener('click', () => selectPreset(button.dataset.minutes)));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncTimer(); });
  window.addEventListener('pageshow', syncTimer);
  window.addEventListener('storage', (event) => {
    if (event.key !== TIMER_STORAGE_KEY) return;
    clearInterval(timer);
    timer = null;
    timerRunning = false;
    timerEndsAt = 0;
    restoreTimer();
    paintTimer();
  });

  dateInput.value = localDate();
  restoreTimer();
  paintTimer();
  load();
  Shell.init('plan');
})();
