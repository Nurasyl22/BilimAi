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

  function medalFor(percent) {
    if (percent >= 90) return '🥇';
    if (percent >= 70) return '🥈';
    if (percent >= 50) return '🥉';
    return '📘';
  }

  function render(progress) {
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

  (async function boot() {
    const session = await Shell.init('progress');
    if (!session) return;

    render(session.progress);
    Shell.onRefresh = () => render(Shell.progress);

    const fresh = await Shell.refreshProgress();
    if (fresh) render(fresh);
  })();
})();
