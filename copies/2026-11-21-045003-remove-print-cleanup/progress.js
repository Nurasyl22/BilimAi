'use strict';

/**
 * Прогресс беті — жиынтық статистика және тест тарихы.
 *
 * Келісім (тесттер осыған сүйенеді):
 *   #progressPoints / #progressTests / #progressAverage
 *   .history-item — әр тест жазбасы
 */

(function () {
  const pointsEl = document.getElementById('progressPoints');
  const testsEl = document.getElementById('progressTests');
  const averageEl = document.getElementById('progressAverage');
  const streakEl = document.getElementById('progressStreak');
  const historyEl = document.getElementById('historyList');
  const countEl = document.getElementById('historyCount');
  const dailyMinutesEl = document.getElementById('dailyMinutes');
  const weeklyTestsEl = document.getElementById('weeklyTests');
  const goalStatusEl = document.getElementById('goalStatus');
  const badgesEl = document.getElementById('badgesList');
  const masteryEl = document.getElementById('masteryList');
  const mistakesEl = document.getElementById('mistakesList');
  const retryEl = document.getElementById('mistakesRetry');
  const weeklyReportEl = document.getElementById('weeklyReport');
  const searchInput = document.getElementById('learningSearch');
  const searchResultsEl = document.getElementById('searchResults');
  let currentProgress = null;

  function thisWeek(quizzes) {
    const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return quizzes.filter((item) => Date.parse(item.date) >= since);
  }

  function renderExtras(progress) {
    const quizzes = progress.quizzes || [];
    const weekly = thisWeek(quizzes);
    const goals = { dailyMinutes: 20, weeklyTests: 3, ...(progress.goals || {}) };
    if (dailyMinutesEl) dailyMinutesEl.value = String(goals.dailyMinutes);
    if (weeklyTestsEl) weeklyTestsEl.value = String(goals.weeklyTests);
    if (goalStatusEl) goalStatusEl.textContent = `${weekly.length}/${goals.weeklyTests} тест`;

    const badges = [
      [quizzes.length >= 1, '🌱', 'Алғашқы қадам', 'Бірінші тест тапсырылды'],
      [quizzes.length >= 5, '📘', 'Ізденуші', '5 тест тапсырылды'],
      [quizzes.length >= 15, '🏅', 'Тапқыр оқушы', '15 тест тапсырылды'],
      [Number(progress.streak) >= 3, '🔥', 'Үш күн қатарынан', 'Оқу әдеті қалыптасуда'],
      [UiKit.averagePercent(progress) >= 80 && quizzes.length >= 3, '⭐', 'Жоғары нәтиже', 'Орташа нәтиже 80%+'],
      [Number(progress.notesCreated) >= 3, '📝', 'Конспект шебері', '3 конспект жасалды']
    ];
    if (badgesEl) badgesEl.innerHTML = badges.map(([earned, icon, title, text]) => `<div class="achievement${earned ? ' is-earned' : ''}"><span>${icon}</span><div><strong>${title}</strong><small>${text}</small></div></div>`).join('');

    const topics = new Map();
    quizzes.forEach((item) => {
      const key = `${item.grade || ''}|${item.subject || 'Жалпы тест'}|${item.topic || 'Тақырып'}`;
      const previous = topics.get(key) || { ...item, total: 0, sum: 0, count: 0 };
      previous.sum += Number(item.percent) || 0;
      previous.count += 1;
      topics.set(key, previous);
    });
    const ranked = [...topics.values()].sort((a, b) => (b.sum / b.count) - (a.sum / a.count)).slice(0, 8);
    if (masteryEl) masteryEl.innerHTML = ranked.length ? ranked.map((item) => {
      const value = Math.round(item.sum / item.count);
      return `<div class="mastery-row"><div><strong>${UiKit.escapeHtml(item.subject || 'Жалпы тест')}</strong><small>${UiKit.escapeHtml(item.topic || 'Тақырып')}</small></div><span>${value}%</span><i><b style="width:${value}%"></b></i></div>`;
    }).join('') : '<p class="empty-state">Алғашқы тесттен кейін мұнда тақырыптар көрінеді.</p>';

    const mistakes = Array.isArray(progress.mistakes) ? progress.mistakes.slice(0, 4) : [];
    if (mistakesEl) mistakesEl.innerHTML = mistakes.length ? mistakes.map((item) => `<div class="mistake-row"><strong>${UiKit.escapeHtml(item.subject || '')}</strong><span>${UiKit.escapeHtml(item.question)}</span><small>${UiKit.escapeHtml(item.topic || '')}</small></div>`).join('') : '<p class="empty-state">Қате сұрақтар әлі жоқ.</p>';
    if (retryEl) {
      const item = mistakes[0];
      retryEl.classList.toggle('hidden', !item);
      if (item) retryEl.href = `quiz.html?topic=${encodeURIComponent(item.topic)}&subject=${encodeURIComponent(item.subject)}`;
    }

    const avg = weekly.length ? Math.round(weekly.reduce((sum, item) => sum + (Number(item.percent) || 0), 0) / weekly.length) : 0;
    const weak = ranked.slice().sort((a, b) => (a.sum / a.count) - (b.sum / b.count))[0];
    if (weeklyReportEl) weeklyReportEl.innerHTML = `<strong>Соңғы 7 күн</strong><p>${weekly.length} тест тапсырылды, орташа нәтиже — ${avg}%.</p><p>${weak ? `Қайталауға ұсыныс: ${UiKit.escapeHtml(weak.subject)} — ${UiKit.escapeHtml(weak.topic)}.` : 'Тест тапсырып, алғашқы есепті ал.'}</p>`;
  }

  function medalFor(percent) {
    if (percent >= 90) return '🥇';
    if (percent >= 70) return '🥈';
    if (percent >= 50) return '🥉';
    return '📘';
  }

  function render(progress) {
    currentProgress = progress;
    const points = UiKit.totalPoints(progress);
    const tests = UiKit.quizCount(progress);
    const average = UiKit.averagePercent(progress);
    const streak = Number(progress && progress.streak) || 0;
    const quizzes = (progress && progress.quizzes) || [];

    if (pointsEl) pointsEl.textContent = String(points);
    if (testsEl) testsEl.textContent = String(tests);
    if (averageEl) averageEl.textContent = `${average}%`;
    if (streakEl) streakEl.textContent = String(streak);
    if (countEl) countEl.textContent = String(tests);

    if (averageEl) {
      if (tests === 0) averageEl.style.color = '';
      else if (average >= 80) averageEl.style.color = 'var(--green)';
      else if (average >= 50) averageEl.style.color = 'var(--orange)';
      else averageEl.style.color = 'var(--rose)';
    }

    renderExtras(progress);
    if (!historyEl) return;

    if (!quizzes.length) {
      historyEl.innerHTML = `<p class="empty-state" data-i18n="progress.history.empty">${I18n.t(
        'progress.history.empty'
      )}</p>`;
      return;
    }

    historyEl.innerHTML = quizzes
      .map((item) => {
        const percent = Number(item.percent) || 0;
        const grade = Number(item.grade);
        const subject = item.subject ? UiKit.escapeHtml(item.subject) : 'Жалпы тест';
        const topic = item.topic ? UiKit.escapeHtml(item.topic) : 'Тақырып көрсетілмеген';
        const level = grade >= 5 && grade <= 11 ? `${grade}-сынып` : '—';
        return `
          <div class="history-item">
            <span class="history-medal" aria-hidden="true">${medalFor(percent)}</span>
            <div class="history-main">
              <div class="history-title"><strong>${subject}</strong><span class="history-grade">${level}</span></div>
              <p class="history-topic">${topic}</p>
              <small>${UiKit.escapeHtml(UiKit.formatDate(item.date))} · ${UiKit.escapeHtml(UiKit.formatTime(item.date))} · ${item.score}/${item.total} дұрыс жауап</small>
              <div class="progress-bar"><span style="width:${percent}%"></span></div>
            </div>
            <span class="history-score">${percent}%</span>
          </div>
        `;
      })
      .join('');
  }

  async function searchLearning(value) {
    const query = String(value || '').trim().toLocaleLowerCase('kk');
    if (!searchResultsEl) return;
    if (!query) { searchResultsEl.innerHTML = ''; return; }
    const fromTests = (currentProgress && currentProgress.quizzes || []).map((item) => `${item.subject || ''} · ${item.topic || ''}`);
    const fromTopics = Object.values(window.GRADE_TOPICS || {}).flat().flatMap((subject) => subject.topics.map((topic) => `${subject.name} · ${topic}`));
    const found = [...new Set([...fromTests, ...fromTopics])].filter((text) => text.toLocaleLowerCase('kk').includes(query)).slice(0, 8);
    let chats = [];
    try {
      const response = await fetch('/api/chats');
      const data = response.ok ? await response.json() : {};
      chats = (data.chats || []).filter((chat) => String(chat.title || '').toLocaleLowerCase('kk').includes(query)).slice(0, 4);
    } catch { /* іздеу тесттері бәрібір көрсетіледі */ }
    const topicLinks = found.map((text) => `<a href="quiz.html?topic=${encodeURIComponent(text.split(' · ')[1] || text)}&subject=${encodeURIComponent(text.split(' · ')[0] || '')}">${UiKit.escapeHtml(text)}</a>`);
    const chatLinks = chats.map((chat) => `<a href="tutor.html" class="search-chat">Чат: ${UiKit.escapeHtml(chat.title || 'Жаңа чат')}</a>`);
    searchResultsEl.innerHTML = [...topicLinks, ...chatLinks].length ? [...topicLinks, ...chatLinks].join('') : '<p class="empty-state">Ештеңе табылмады.</p>';
  }

  document.getElementById('saveGoals')?.addEventListener('click', async () => {
    try {
      const res = await API.saveGoals({ dailyMinutes: dailyMinutesEl.value, weeklyTests: weeklyTestsEl.value });
      Shell.progress = res.progress;
      render(res.progress);
    } catch (err) { window.alert(err.message); }
  });
  document.getElementById('printReport')?.addEventListener('click', () => window.print());
  searchInput?.addEventListener('input', () => searchLearning(searchInput.value));

  (async function boot() {
    const session = await Shell.init('progress');
    if (!session) return;

    render(session.progress);
    Shell.onRefresh = () => render(Shell.progress);

    const fresh = await Shell.refreshProgress();
    if (fresh) render(fresh);
  })();
})();
