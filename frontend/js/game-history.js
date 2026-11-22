'use strict';

/**
 * Ойын тарихы беті — ойын/оқу нәтижелерін көрсету, іздеу, сүзу, реттеу.
 *
 * Деректер: /api/game-history (GET)
 * Сақтау: POST /api/game-history
 */

(function () {
  const $ = (id) => document.getElementById(id);

  // Elements
  const searchInput = $('gameSearch');
  const filterTypeSelect = $('gameFilterType');
  const sortBySelect = $('gameSortBy');
  const totalCountEl = $('gameTotalCount');
  const avgPercentEl = $('gameAvgPercent');
  const bestPercentEl = $('gameBestPercent');
  const lastPlayedEl = $('gameLastPlayed');
  const historyCountEl = $('historyCount');
  const historyListEl = $('gameHistoryList');

  let allRecords = [];
  let currentFilter = '';
  let currentSort = 'date-desc';

  // Medal icon based on percent
  function medalFor(percent) {
    if (percent >= 90) return '🥇';
    if (percent >= 70) return '🥈';
    if (percent >= 50) return '🥉';
    return '📘';
  }

  // Get type label in current language
  function getTypeLabel(type) {
    const labels = {
      quiz: I18n.t('game.type.quiz'),
      match: I18n.t('game.type.match'),
      cards: I18n.t('game.type.cards')
    };
    return labels[type] || type || I18n.t('game.type.quiz');
  }

  // Render stats
  function renderStats() {
    const records = allRecords;
    const total = records.length;
    totalCountEl.textContent = String(total);
    historyCountEl.textContent = String(total);

    if (!total) {
      avgPercentEl.textContent = '0%';
      bestPercentEl.textContent = '—';
      lastPlayedEl.textContent = '—';
      return;
    }

    const percents = records.map((r) => Number(r.percent) || 0);
    const avg = Math.round(percents.reduce((a, b) => a + b, 0) / total);
    const best = Math.max(...percents);
    const lastDate = new Date(records[0].date);
    const lastStr = UiKit.formatDate(records[0].date);

    avgPercentEl.textContent = `${avg}%`;
    bestPercentEl.textContent = `${best}%`;
    lastPlayedEl.textContent = lastStr;

    // Color coding
    avgPercentEl.style.color = avg >= 80 ? 'var(--green)' : avg >= 50 ? 'var(--orange)' : 'var(--rose)';
    bestPercentEl.style.color = 'var(--green)';
  }

  // Apply filters and sort
  function getFilteredSorted() {
    let filtered = [...allRecords];

    // Filter by type
    if (currentFilter) {
      filtered = filtered.filter((item) => item.type === currentFilter);
    }

    // Sort
    filtered.sort((a, b) => {
      switch (currentSort) {
        case 'date-asc':
          return new Date(a.date) - new Date(b.date);
        case 'score-desc':
          return Number(b.score) - Number(a.score);
        case 'score-asc':
          return Number(a.score) - Number(b.score);
        case 'percent-desc':
          return Number(b.percent) - Number(a.percent);
        case 'percent-asc':
          return Number(a.percent) - Number(b.percent);
        default: // date-desc
          return new Date(b.date) - new Date(a.date);
      }
    });

    return filtered;
  }

  // Render list
  function render() {
    const query = String(searchInput.value || '').trim().toLocaleLowerCase('kk');
    let records = getFilteredSorted();

    // Search filter
    if (query) {
      records = records.filter((item) => {
        const text = `${item.title} ${item.type}`.toLocaleLowerCase('kk');
        return text.includes(query);
      });
    }

    if (!records.length) {
      historyListEl.innerHTML = '<p class="empty-state" data-i18n="game.history.empty">' + I18n.t('game.history.empty') + '</p>';
      return;
    }

    historyListEl.innerHTML = records.map((item) => {
      const percent = Number(item.percent) || 0;
      const type = item.type || 'quiz';
      const typeLabel = getTypeLabel(type);
      const title = UiKit.escapeHtml(item.title);
      const result = UiKit.escapeHtml(item.result || '');
      const date = UiKit.formatDate(item.date);
      const time = UiKit.formatTime(item.date);
      const score = Number(item.score) || 0;
      const total = Number(item.total) || 0;
      const hasQuizLink = item.quizId && item.type === 'quiz';
      const quizUrl = hasQuizLink ? `/quiz?id=${encodeURIComponent(item.quizId)}` : '';

      return `
        <div class="history-item game-history-item">
          <span class="history-medal" aria-hidden="true">${medalFor(percent)}</span>
          <div class="history-main">
            <div class="history-title">
              <strong>${title}</strong>
              <span class="history-grade">${UiKit.escapeHtml(typeLabel)}</span>
            </div>
            ${result ? `<p class="history-topic">${result}</p>` : ''}
            <small>${date} · ${time} · ${score}/${total} дұрыс жауап</small>
            <div class="progress-bar"><span style="width:${percent}%"></span></div>
          </div>
          <span class="history-score">${percent}%</span>
          ${hasQuizLink ? `<a class="btn history-view-link" href="${quizUrl}" data-i18n="game.history.view">${I18n.t('game.history.view')}</a>` : ''}
        </div>
      `;
    }).join('');
  }

  // Load data from API
  async function loadData() {
    try {
      const data = await API.gameHistory();
      if (data && data.ok && Array.isArray(data.history)) {
        allRecords = data.history;
        renderStats();
        render();
      }
    } catch (err) {
      console.error('Game history load failed:', err);
    }
  }

  // Event listeners
  searchInput?.addEventListener('input', render);
  filterTypeSelect?.addEventListener('change', () => {
    currentFilter = filterTypeSelect.value;
    render();
  });
  sortBySelect?.addEventListener('change', () => {
    currentSort = sortBySelect.value;
    render();
  });

  // Boot
  (async function boot() {
    const session = await Shell.init('gameHistory');
    if (!session) return;

    await loadData();
    Shell.onRefresh = async () => {
      await loadData();
    };
  })();
})();
