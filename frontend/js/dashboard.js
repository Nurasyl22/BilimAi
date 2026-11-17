'use strict';

/**
 * Басты бет: статистика карточкалары мен соңғы тесттер тізімі.
 */

(function () {
  const $ = (id) => document.getElementById(id);

  function renderStats(progress) {
    const points = UiKit.totalPoints(progress);
    const tests = UiKit.quizCount(progress);
    const average = UiKit.averagePercent(progress);
    const streak = Number(progress && progress.streak) || 0;

    const pointsEl = $('pointsValue');
    const testsEl = $('testsValue');
    const averageEl = $('averageValue');
    const streakEl = $('streakValue');

    if (pointsEl) pointsEl.textContent = String(points);
    if (testsEl) testsEl.textContent = String(tests);
    if (averageEl) averageEl.textContent = `${average}%`;
    if (streakEl) streakEl.textContent = String(streak);

    // орташа нәтиже түсі
    if (averageEl) {
      if (average >= 80) averageEl.style.color = 'var(--green)';
      else if (average >= 50) averageEl.style.color = 'var(--orange)';
      else if (tests > 0) averageEl.style.color = 'var(--rose)';
      else averageEl.style.color = '';
    }
  }

  function renderRecent(progress) {
    const list = $('recentList');
    if (!list) return;

    const quizzes = ((progress && progress.quizzes) || []).slice(0, 5);

    if (!quizzes.length) {
      list.innerHTML = `<p class="empty-state" data-i18n="dashboard.empty.recent">${I18n.t(
        'dashboard.empty.recent'
      )}</p>`;
      return;
    }

    list.innerHTML = quizzes
      .map((item) => {
        const percent = Number(item.percent) || 0;
        return `
          <div class="recent-row">
            <span class="dot" aria-hidden="true" style="background:${percent >= 80 ? 'var(--green)' : percent >= 50 ? 'var(--orange)' : 'var(--rose)'}"></span>
            <span>${UiKit.escapeHtml(I18n.t('dashboard.row.quiz'))} · ${item.score}/${item.total}</span>
            <time datetime="${UiKit.escapeHtml(item.date)}">${UiKit.escapeHtml(UiKit.formatDate(item.date, { short: true }))} · ${UiKit.escapeHtml(UiKit.formatTime(item.date))}</time>
          </div>
        `;
      })
      .join('');
  }

  function render(progress) {
    renderStats(progress);
    renderRecent(progress);
  }

  (async function boot() {
    const session = await Shell.init('dashboard');
    if (!session) return;

    render(session.progress);

    // тіл ауысқанда динамикалық мәтіндерді қайта саламыз
    Shell.onRefresh = () => render(Shell.progress);

    // сервердегі ең соңғы прогресті аламыз
    const fresh = await Shell.refreshProgress();
    if (fresh) render(fresh);
  })();
})();
