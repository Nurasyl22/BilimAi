'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const filters = $('learningFilters');
  const map = $('learningMap');
  const catalog = $('learningCatalog');
  const labels = {
    kk: { all: '🎓 Барлық пән', math: '🔢 Математика', reading: '📖 Тілдер', science: '🔬 Жаратылыстану', creativity: '🎨 Шығармашылық', logic: '🧩 Басқа пәндер', empty: 'Бұл сүзгіде пән жоқ.', loadError: 'Пәндер картасы жүктелмеді.', loadHelp: 'Бетті жаңартып көр. Мәселе қайталанса, әкімшіге хабарла.', loadFailed: 'Жүктеу қатесі', done: 'өтілген', current: 'келесі', locked: 'жабық', doneCard: 'Өтілді · қайта қарауға болады', currentCard: 'Келесі сабақ · тест баста', lockedCard: 'Алдыңғы тақырыпты аяқта', lesson: 'сабақ', go: '▶ Бастау', review: 'Қайталау', topics: 'тақырып', questions: 'сұрақ' },
    ru: { all: '🎓 Все предметы', math: '🔢 Математика', reading: '📖 Языки', science: '🔬 Естественные науки', creativity: '🎨 Творчество', logic: '🧩 Другие предметы', empty: 'В этой категории пока нет предметов.', loadError: 'Не удалось загрузить карту предметов.', loadHelp: 'Обнови страницу. Если ошибка повторится, сообщи администратору.', loadFailed: 'Ошибка загрузки', done: 'пройдено', current: 'следующий', locked: 'закрыт', doneCard: 'Пройдено · можно повторить', currentCard: 'Следующий урок · начни тест', lockedCard: 'Сначала пройди предыдущую тему', lesson: 'уроков', go: '▶ Начать', review: 'Повторить', topics: 'тем', questions: 'вопросов' },
    en: { all: '🎓 All subjects', math: '🔢 Math', reading: '📖 Languages', science: '🔬 Science', creativity: '🎨 Creative', logic: '🧩 Other subjects', empty: 'No subjects in this category yet.', loadError: 'Could not load the subject map.', loadHelp: 'Refresh the page. If it happens again, contact the administrator.', loadFailed: 'Loading error', done: 'completed', current: 'up next', locked: 'locked', doneCard: 'Completed · review any time', currentCard: 'Up next · start the quiz', lockedCard: 'Complete the previous topic first', lesson: 'lessons', go: '▶ Start', review: 'Review', topics: 'topics', questions: 'questions' }
  };
  const t = (key) => (labels[I18n.lang] || labels.kk)[key] || labels.kk[key];
  let grade = 9;
  let subjects = [];
  let progress = null;
  let filter = 'all';
  let selected = 0;

  function doneTopics(subject) {
    const quizzes = Array.isArray(progress && progress.quizzes) ? progress.quizzes : [];
    return new Set(quizzes.filter((quiz) => String(quiz.subject || '').trim().toLocaleLowerCase() === subject.toLocaleLowerCase()).map((quiz) => String(quiz.topic || '').trim().toLocaleLowerCase()));
  }

  function category(subject) {
    const name = subject.toLocaleLowerCase();
    if (/алгебра|геометр|математика/.test(name)) return 'math';
    if (/тіл|әдебиет|english|ағылшын/.test(name)) return 'reading';
    if (/физика|химия|биология|жаратылыстану/.test(name)) return 'science';
    if (/информатика|өнер|музыка/.test(name)) return 'creativity';
    return 'logic';
  }

  function visibleSubjects() {
    return subjects.map((subject, index) => ({ subject, index })).filter(({ subject }) => filter === 'all' || category(subject.name) === filter);
  }

  function lessonState(subject, index) {
    const done = doneTopics(subject);
    const key = subject.topics[index].toLocaleLowerCase();
    if (done.has(key)) return 'done';
    const firstUndone = subject.topics.findIndex((topic) => !done.has(topic.toLocaleLowerCase()));
    return index === firstUndone ? 'current' : 'locked';
  }

  function renderFilters() {
    const options = ['all', 'math', 'reading', 'science', 'creativity', 'logic'].map((key) => [key, t(key)]);
    filters.innerHTML = options.map(([id, label]) => `<button type="button" class="learning-filter${filter === id ? ' is-active' : ''}" data-filter="${id}">${label}</button>`).join('');
    filters.querySelectorAll('[data-filter]').forEach((button) => button.addEventListener('click', () => { filter = button.dataset.filter; selected = visibleSubjects()[0]?.index ?? 0; render(); }));
  }

  function renderMap() {
    const visible = visibleSubjects();
    if (!visible.length) {
      map.innerHTML = `<p class="learning-map-message">${subjects.length ? t('empty') : t('loadError')}</p>`;
      return;
    }
    if (!visible.some((item) => item.index === selected)) selected = visible[0].index;
    const active = subjects[selected];
    const width = 1000;
    const height = 225;
    const points = active.topics.map((_, index) => ({
      x: active.topics.length < 2 ? width / 2 : 60 + index * (width - 120) / (active.topics.length - 1),
      y: index % 2 === 0 ? 135 : 72
    }));
    const line = points.map((point) => `${point.x},${point.y}`).join(' ');
    map.innerHTML = `<svg class="learning-path-line" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}"/></svg>${points.map((point, index) => {
      const state = lessonState(active, index);
      const icon = state === 'done' ? '✓' : state === 'current' ? '▶' : '🔒';
      const label = active.topics[index];
      return `<button type="button" class="learning-node is-${state}" data-lesson="${index}" style="--x:${point.x / width * 100}%;--y:${point.y / height * 100}%" ${state === 'locked' ? 'disabled aria-disabled="true"' : ''} aria-label="${UiKit.escapeHtml(label)} · ${t(state)}"><span>${icon}</span><small>${UiKit.escapeHtml(label)}</small></button>`;
    }).join('')}`;
    map.querySelectorAll('[data-lesson]').forEach((button) => button.addEventListener('click', () => openLesson(active, Number(button.dataset.lesson))));
  }

  function renderCatalog() {
    if (!subjects.length) {
      catalog.innerHTML = `<section class="learning-empty card"><span>📚</span><strong>${t('loadError')}</strong><p>${t('loadHelp')}</p><a class="btn btn-primary" href="/quiz">${t('go')}</a></section>`;
      return;
    }
    catalog.innerHTML = visibleSubjects().map(({ subject, index: subjectIndex }) => {
      const done = doneTopics(subject);
      const count = subject.topics.filter((topic) => done.has(topic.toLocaleLowerCase())).length;
      const percent = Math.round(count / subject.topics.length * 100);
      const isSelected = subjectIndex === selected;
      const cards = isSelected ? `<div class="learning-lessons-grid">${subject.topics.map((topic, index) => {
        const state = lessonState(subject, index);
        const emoji = state === 'done' ? '✅' : state === 'current' ? '📘' : '🔒';
        const href = `/quiz?grade=${grade}&subject=${encodeURIComponent(subject.name)}&topic=${encodeURIComponent(topic)}`;
        const description = state === 'done' ? t('doneCard') : state === 'current' ? t('currentCard') : t('lockedCard');
        return `<article class="learning-lesson is-${state}"><span class="learning-lesson-icon">${emoji}</span><div class="learning-lesson-copy"><strong>${UiKit.escapeHtml(topic)}</strong><small>${description}</small></div><span class="learning-lesson-meta">📝 15 ${t('questions')}</span>${state === 'locked' ? '<button class="btn btn-sm" disabled>🔒</button>' : `<a class="btn btn-sm ${state === 'current' ? 'btn-primary' : ''}" href="${href}">${state === 'done' ? t('review') : t('go')}</a>`}</article>`;
      }).join('')}</div>` : '';
      const emoji = category(subject.name) === 'math' ? '🔢' : category(subject.name) === 'reading' ? '📖' : category(subject.name) === 'science' ? '🔬' : '🧠';
      return `<section class="learning-subject-block${isSelected ? ' is-open' : ''}"><button class="learning-subject-summary" type="button" data-subject-index="${subjectIndex}"><span class="learning-subject-icon">${emoji}</span><span class="learning-subject-main"><strong>${UiKit.escapeHtml(subject.name)}</strong><small>${subject.topics.length} ${t('lesson')} · ${count}/${subject.topics.length} ${t('lesson')}</small><span class="learning-mini-progress"><i style="width:${percent}%"></i></span></span><strong class="learning-percent">${percent}%</strong></button>${cards}</section>`;
    }).join('');
    catalog.querySelectorAll('[data-subject-index]').forEach((button) => button.addEventListener('click', () => { selected = Number(button.dataset.subjectIndex); render(); }));
  }

  function openLesson(subject, index) {
    if (lessonState(subject, index) === 'locked') return;
    location.href = `/quiz?grade=${grade}&subject=${encodeURIComponent(subject.name)}&topic=${encodeURIComponent(subject.topics[index])}`;
  }

  function render() {
    const finished = subjects.reduce((sum, subject) => sum + subject.topics.filter((topic) => doneTopics(subject).has(topic.toLocaleLowerCase())).length, 0);
    $('learningSubjectCount').textContent = String(subjects.length);
    $('learningLessonCount').textContent = String(subjects.reduce((sum, subject) => sum + subject.topics.length, 0));
    $('learningDoneCount').textContent = String(finished);
    $('learningGrade').textContent = `${grade}-сынып`;
    renderFilters();
    renderMap();
    renderCatalog();
  }

  (async function boot() {
    try {
      const session = await Shell.init('lessons');
      if (!session) return;
      progress = session.progress && typeof session.progress === 'object' ? session.progress : {};
      const parsedGrade = Number(session.user && session.user.grade);
      grade = Number.isInteger(parsedGrade) && parsedGrade >= 5 && parsedGrade <= 11 ? parsedGrade : 9;
      const catalogByGrade = window.GRADE_TOPICS && window.GRADE_TOPICS[grade];
      subjects = Array.isArray(catalogByGrade)
        ? catalogByGrade.filter((subject) => subject && subject.name && Array.isArray(subject.topics) && subject.topics.length).map((subject) => ({ name: String(subject.name), topics: subject.topics.map(String) }))
        : [];
      const quizzes = Array.isArray(progress.quizzes) ? progress.quizzes : [];
      const lastQuiz = quizzes.find((quiz) => quiz && quiz.topic && quiz.subject);
      if (lastQuiz) {
        const subjectIndex = subjects.findIndex((subject) => subject.name.toLocaleLowerCase() === String(lastQuiz.subject).toLocaleLowerCase());
        if (subjectIndex >= 0) selected = subjectIndex;
      }
      render();
      Shell.onRefresh = () => {
        progress = Shell.progress && typeof Shell.progress === 'object' ? Shell.progress : {};
        render();
      };
    } catch (error) {
      console.error('[lessons] оқу картасын жүктеу сәтсіз:', error);
      $('learningGrade').textContent = t('loadFailed');
      render();
    }
  })();
})();
