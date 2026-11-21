'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const icons = { quiz: '🧠', notes: '📝', streak: '🔥', average: '🎯', points: '⭐', subjects: '🌈' };
  const titles = {
    first_quiz: ['Алғашқы қадам', 'Бірінші тестті аяқта', 'Тестке қадам'],
    quiz_5: ['Ізденімпаз', '5 тест тапсыр', 'Үздіксіз жаттығу'],
    quiz_15: ['Білім жинаушы', '15 тест тапсыр', 'Тәжірибе шебері'],
    quiz_30: ['Тест марафоны', '30 тест тапсыр', 'Нағыз білім марафоны'],
    note_1: ['Бірінші конспект', 'Алғашқы конспектіңді жаса', 'Білімді жинақта'],
    note_5: ['Ой жүйелеуші', '5 конспект жаса', 'Конспект қоры'],
    note_15: ['Конспект шебері', '15 конспект жаса', 'Ақылды жазбалар'],
    streak_3: ['Ынталы оқушы', '3 күн қатарынан оқы', 'Жақсы әдет'],
    streak_7: ['Апталық қарқын', '7 күн қатарынан оқы', 'Бір апта тұрақтылық'],
    streak_14: ['Тұрақтылық үлгісі', '14 күн қатарынан оқы', 'Екі апта алға'],
    average_80: ['Нық білім', 'Кемінде 3 тест тапсырып, 80% орташа нәтижеге жет', 'Жоғары нәтиже'],
    average_90: ['Жарқын нәтиже', 'Кемінде 5 тест тапсырып, 90% орташа нәтижеге жет', 'Шеберлік деңгейі'],
    points_100: ['Алғашқы 100 ұпай', '100 ұпай жина', 'Жүзийн босого'],
    points_500: ['Ұпай жинаушы', '500 ұпай жина', 'Үлкен белес'],
    subjects_3: ['Кең өріс', '3 түрлі пәннен тест тапсыр', 'Әртүрлі пәндер']
  };
  const milestones = [
    { id: 'first_quiz', category: 'quiz', target: 1 }, { id: 'quiz_5', category: 'quiz', target: 5 }, { id: 'quiz_15', category: 'quiz', target: 15 }, { id: 'quiz_30', category: 'quiz', target: 30 },
    { id: 'note_1', category: 'notes', target: 1 }, { id: 'note_5', category: 'notes', target: 5 }, { id: 'note_15', category: 'notes', target: 15 },
    { id: 'streak_3', category: 'streak', target: 3 }, { id: 'streak_7', category: 'streak', target: 7 }, { id: 'streak_14', category: 'streak', target: 14 },
    { id: 'average_80', category: 'average', target: 80, minTests: 3 }, { id: 'average_90', category: 'average', target: 90, minTests: 5 },
    { id: 'points_100', category: 'points', target: 100 }, { id: 'points_500', category: 'points', target: 500 },
    { id: 'subjects_3', category: 'subjects', target: 3 }
  ];
  let filter = 'all';
  let records = [];

  function getRecords(progress) {
    const quizzes = Array.isArray(progress && progress.quizzes) ? progress.quizzes : [];
    const values = {
      quiz: quizzes.length,
      notes: Number(progress && progress.notesCreated) || 0,
      streak: Number(progress && progress.streak) || 0,
      average: UiKit.averagePercent(progress),
      points: UiKit.totalPoints(progress),
      subjects: new Set(quizzes.map((quiz) => String(quiz.subject || '').trim().toLocaleLowerCase()).filter(Boolean)).size
    };
    return milestones.map((milestone) => {
      const current = Math.max(0, values[milestone.category]);
      const earned = current >= milestone.target && (!milestone.minTests || quizzes.length >= milestone.minTests);
      const metricRatio = Math.min(1, current / milestone.target);
      const gateRatio = milestone.minTests ? Math.min(1, quizzes.length / milestone.minTests) : 1;
      const ratio = Math.min(metricRatio, gateRatio);
      const title = titles[milestone.id];
      return { ...milestone, current, earned, ratio, title: title[0], description: title[1], gate: milestone.minTests && quizzes.length < milestone.minTests ? `${quizzes.length}/${milestone.minTests} тест` : '' };
    });
  }

  function render() {
    const search = $('achievementSearch').value.trim().toLocaleLowerCase();
    let visible = records.filter((item) => filter === 'all' || (filter === 'earned' ? item.earned : !item.earned));
    if (search) visible = visible.filter((item) => `${item.title} ${item.description}`.toLocaleLowerCase().includes(search));
    const safe = UiKit.escapeHtml;
    $('achievementGrid').innerHTML = visible.length ? visible.map((item) => {
      const shown = item.category === 'average' ? Math.min(item.current, item.target) : Math.min(item.current, item.target);
      const percent = Math.round(item.ratio * 100);
      return `<article class="achievement-card${item.earned ? ' is-earned' : ''}" data-achievement-id="${item.id}">
        <div class="achievement-card-top"><span class="achievement-icon">${icons[item.category]}</span><span class="achievement-state">${item.earned ? 'АШЫЛДЫ ✓' : item.gate ? `ШАРТ: ${safe(item.gate)}` : `${percent}%`}</span></div>
        <h3><button class="achievement-title-button" type="button">${safe(item.title)}</button></h3><p>${safe(item.description)}</p>
        <div class="achievement-progress-label"><span>${item.category === 'average' ? 'Орташа нәтиже' : 'Прогресс'}</span><strong>${item.category === 'average' ? `${shown}%` : `${Math.min(item.current, item.target)} / ${item.target}`}</strong></div>
        <div class="achievement-progress"><i style="width:${percent}%"></i></div>
        ${item.earned ? '<a class="achievement-action" href="/quiz">Тағы бір тест тапсыр →</a>' : `<a class="achievement-action" href="${item.category === 'notes' ? '/notes' : item.category === 'streak' || item.category === 'points' ? '/plan' : '/quiz'}">${item.category === 'notes' ? 'Конспект жасау →' : item.category === 'streak' || item.category === 'points' ? 'Жоспарлау →' : 'Білімді тексер →'}</a>`}
      </article>`;
    }).join('') : '<div class="achievement-no-results">Іздеу шартына сай жетістік табылмады.</div>';
  }

  function showDetails(item) {
    if (!item) return;
    const label = item.category === 'average' ? `${item.current}% / ${item.target}%` : `${Math.min(item.current, item.target)} / ${item.target}`;
    const action = item.category === 'notes' ? ['/notes', 'Конспект жасау'] : item.category === 'streak' || item.category === 'points' ? ['/plan', 'Күн жоспарын ашу'] : ['/quiz', 'Тест тапсыру'];
    const progress = Math.round(item.ratio * 100);
    const testGate = item.minTests ? `<p class="achievement-gate">Қажет: кемінде ${item.minTests} тест · қазір ${UiKit.quizCount(Shell.progress)} тест.</p>` : '';
    $('achievementDialogContent').innerHTML = `<div class="achievement-dialog-title"><span>${icons[item.category]}</span><div><span class="plan-kicker">${item.earned ? 'ҚҰТТЫҚТАЙМЫЗ · АШЫЛДЫ' : 'КЕЛЕСІ БЕЛЕС'}</span><h2 id="achievementDialogTitle">${UiKit.escapeHtml(item.title)}</h2></div></div><p class="detail-dialog-subtitle">${UiKit.escapeHtml(item.description)}</p><section class="achievement-condition"><strong>Шарты</strong><p>${UiKit.escapeHtml(item.description)}</p>${testGate}</section><div class="dialog-progress-summary"><div><span>Сенің нәтижең</span><strong>${label}</strong></div><span>${progress}%</span></div><div class="achievement-progress"><i style="width:${progress}%"></i></div><div class="achievement-how"><strong>${item.earned ? 'Осылай жалғастыр' : 'Қалай жетуге болады?'}</strong><p>${item.earned ? 'Бұл жетістік сенің аккаунтыңда ашылды. Келесі белеске бағыт ал.' : item.minTests ? `Кемінде ${item.minTests} тест тапсыр. Содан кейін орташа нәтижеңді ${item.target}%-дан жоғары ұста.` : item.category === 'streak' ? 'Күнделікті оқу жоспарын ашып, күн сайын бір тапсырманы орындап белгіле.' : item.category === 'notes' ? 'Кез келген тақырыпқа конспект жаса. Әр дайын конспект есепке қосылады.' : item.category === 'subjects' ? 'Әртүрлі пәндерді таңдап, тесттерін орында.' : item.category === 'points' ? 'Тесттерді орындап, дұрыс жауаптар арқылы ұпай жина.' : 'Тақырып таңдап, тестті аяқта. Нәтижең орташа ұпайға автоматты түрде қосылады.'}</p></div><div class="detail-dialog-actions"><a class="btn btn-primary" href="${action[0]}">${action[1]} →</a><button class="btn" type="button" data-close-dialog>Жабу</button></div>`;
    $('achievementDialog').showModal();
  }

  function apply(progress) {
    records = getRecords(progress || {});
    const earned = records.filter((item) => item.earned).length;
    const next = records.filter((item) => !item.earned).sort((a, b) => b.ratio - a.ratio)[0];
    $('achievementCount').textContent = `${earned}/${records.length}`;
    $('achievementEarnedMetric').textContent = String(earned);
    $('achievementNextMetric').textContent = next ? `${next.title} · ${Math.round(next.ratio * 100)}%` : 'Барлығы ашық!';
    $('achievementPointsMetric').textContent = String(UiKit.totalPoints(progress));
    $('achievementTestsMetric').textContent = String(UiKit.quizCount(progress));
    $('achievementOverallBar').style.width = `${Math.round((earned / records.length) * 100)}%`;
    $('achievementGreeting').textContent = earned ? (earned === records.length ? 'Барлық жетістікті аштың!' : 'Сенің еңбегің нәтиже беріп жатыр!') : 'Әр қадам — жаңа жетістік';
    $('achievementSpotlight').innerHTML = next ? `<span class="spotlight-icon">${icons[next.category]}</span><div><span class="plan-kicker">КЕЛЕСІ МАҚСАТ</span><strong>${UiKit.escapeHtml(next.title)}</strong><p>${UiKit.escapeHtml(next.description)}${next.gate ? ` · ${UiKit.escapeHtml(next.gate)}` : ''}</p></div><div class="spotlight-progress"><strong>${Math.round(next.ratio * 100)}%</strong><div class="achievement-progress"><i style="width:${Math.round(next.ratio * 100)}%"></i></div></div>` : '<span class="spotlight-icon">🏆</span><div><span class="plan-kicker">ҚҰТТЫҚТАЙМЫЗ!</span><strong>Барлық жетістік ашылды</strong><p>Біліміңді әрі қарай дамыта бер!</p></div>';
    render();
  }

  document.querySelectorAll('.achievement-filters button').forEach((button) => button.addEventListener('click', () => {
    filter = button.dataset.filter;
    document.querySelectorAll('.achievement-filters button').forEach((item) => item.classList.toggle('active', item === button));
    render();
  }));
  $('achievementSearch').addEventListener('input', render);
  $('achievementGrid').addEventListener('click', (event) => {
    if (event.target.closest('a')) return;
    const card = event.target.closest('[data-achievement-id]');
    if (card) showDetails(records.find((item) => item.id === card.dataset.achievementId));
  });
  $('achievementDialog').addEventListener('click', (event) => {
    if (event.target === $('achievementDialog') || event.target.closest('[data-close-dialog]')) $('achievementDialog').close();
  });

  (async function boot() {
    const session = await Shell.init('achievements');
    if (!session) return;
    apply(session.progress || {});
    Shell.onRefresh = () => apply(Shell.progress || {});
    const progress = await Shell.refreshProgress();
    if (progress) apply(progress);
  })();
})();
