'use strict';

/**
 * Тест беті — сұрақтарды нақты таңдалған AI моделі құрады.
 *
 * Пән + 9-сынып тақырыбы → POST /api/ai/quiz → модель 15 сұрақ қайтарады →
 * нәтиже серверге сақталады. Тіркелген сұрақтар мен дайын жауаптар ЖОҚ.
 *
 * Келісім (тесттер осыған сүйенеді):
 *   #quizCounter      — "1 / 15"
 *   #nextQuestion     — басында disabled
 *   .quiz-question    — сұрақ мәтіні
 *   .answer-option    — 4 нұсқа
 *   #quizResult       — нәтиже карточкасы (.hidden емес болып көрінеді)
 *   .result-score     — "80%" түрінде
 */

(function () {
  const QUIZ_COUNT = 15;
  const gradesEl = document.getElementById('quizGrades');
  const subjectsEl = document.getElementById('quizSubjects');
  const topicsWrapEl = document.getElementById('quizTopicsWrap');
  const topicsTitleEl = document.getElementById('quizTopicsTitle');
  const topicsEl = document.getElementById('quizTopics');
  const startBtn = document.getElementById('startTopicQuiz');
  const setupEl = document.getElementById('quizSetup');
  const topicLabelEl = document.getElementById('quizTopicLabel');

  let questions = [];

  const card = document.getElementById('quizCard');
  const counterEl = document.getElementById('quizCounter');
  const barEl = document.getElementById('quizProgressBar');
  const questionEl = document.getElementById('quizQuestionLabel');
  const answersEl = document.getElementById('quizAnswers');
  const msgEl = document.getElementById('quizMsg');
  const nextBtn = document.getElementById('nextQuestion');
  const prevBtn = document.getElementById('prevQuestion');
  const resultEl = document.getElementById('quizResult');
  const resultScoreEl = document.getElementById('resultScore');
  const resultCaptionEl = document.getElementById('resultCaption');
  const resultEmojiEl = document.getElementById('resultEmoji');
  const resultBreakdownEl = document.getElementById('resultBreakdown');
  const retryBtn = document.getElementById('retryQuiz');
  const dailyLimitEl = document.getElementById('quizDailyLimit');
  const historyEl = document.getElementById('quizHistory');
  const historyListEl = document.getElementById('quizHistoryList');

  let index = 0;
  let selected = null;
  let score = 0;
  let answers = [];
  let finished = false;
  let loading = false;
  let saving = false;
  let currentSubject = null;
  let currentTopic = '';
  let currentGrade = null;
  const DAILY_QUIZ_LIMIT = 5;
  let dailyRemaining = DAILY_QUIZ_LIMIT;

  function updateDailyLimit(data) {
    dailyRemaining = Math.max(0, Number(data && data.remaining) || 0);
    const completed = Math.max(0, Number(data && data.completedToday) || 0);
    const limit = Math.max(1, Number(data && data.limit) || DAILY_QUIZ_LIMIT);
    if (dailyLimitEl) {
      dailyLimitEl.textContent = dailyRemaining > 0
        ? `Бүгін ${completed}/${limit} тест орындалды · тағы ${dailyRemaining} тест қалды.`
        : `Бүгінгі ${limit} тест лимиті аяқталды. Ертең қайта тапсыра аласың.`;
    }
    if (startBtn && dailyRemaining <= 0) startBtn.disabled = true;
    if (retryBtn) retryBtn.disabled = dailyRemaining <= 0;
  }

  const preset = new URLSearchParams(location.search);
  const presetTopic = String(preset.get('topic') || '').trim();
  const presetGrade = Number(preset.get('grade'));

  // Parse quiz ID from URL: supports both /quiz?id=<uuid> and /quiz/<uuid>
  let currentQuizId = String(preset.get('id') || '').trim();
  if (!currentQuizId) {
    const pathMatch = location.pathname.match(/^\/quiz\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    if (pathMatch) currentQuizId = pathMatch[1];
  }

  function setMsg(text) {
    if (msgEl) msgEl.textContent = text || '';
  }

  /* ---------------------------------------------------- API helpers */
  async function apiGet(path) {
    const res = await fetch(path, { credentials: 'include' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Сұрау сәтсіз аяқталды');
    return data;
  }

  async function apiPost(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Сұрау сәтсіз аяқталды');
    return data;
  }

  /* ---------------------------------------------------- загрузить сохранённые тесты (все) */
  async function loadAllSavedQuizzes() {
    try {
      const data = await apiGet('/api/quiz/current');
      const list = Array.isArray(data.currentQuizzes) ? data.currentQuizzes : [];

      // If we have a specific topic selected, find matching saved quiz
      if (currentGrade !== null || currentSubject || currentTopic) {
        return list.find((cq) => {
          const gradeMatch = currentGrade === null || cq.grade === currentGrade;
          const subjectMatch = !currentSubject || cq.subject === currentSubject;
          const topicMatch = !currentTopic || cq.topic === currentTopic;
          return gradeMatch && subjectMatch && topicMatch;
        }) || null;
      }

      // Otherwise return the first one (or null)
      return list.length > 0 ? list[0] : null;
    } catch (err) {
      console.warn('[quiz] сақталған тесттерді жүктеу сәтсіз:', err.message);
      return null;
    }
  }

  /* ---------------------------------------------------- сақтау (авто-сақтау әр жауап сайын) */
  async function saveQuizState(quizId) {
    if (saving || finished || loading) return;
    if (!currentGrade || !currentSubject || !currentTopic) return;
    if (!questions.length) return;

    saving = true;
    try {
      await apiPost('/api/quiz/save-state', {
        grade: currentGrade,
        subject: currentSubject,
        topic: currentTopic,
        questions: questions.map(q => ({ q: q.q, options: q.options, correct: q.correct })),
        answers,
        index,
        score,
        startedAt: (window.quizStartedAt || new Date().toISOString()),
        quizId: quizId || currentQuizId
      });
    } catch (err) {
      console.warn('[quiz] күй сақтау сәтсіз:', err.message);
    } finally {
      saving = false;
    }
  }

  async function clearQuizState(quizId) {
    try {
      await apiPost('/api/quiz/save-state', { action: 'clear', quizId: quizId || currentQuizId });
    } catch (err) {
      console.warn('[quiz] күй тазау сәтсіз:', err.message);
    }
  }

  /* ---------------------------------------------------- модельден алу */
  async function loadQuestions() {
    if (loading || !currentSubject || !currentTopic) return;
    try {
      updateDailyLimit(await API.quizDailyLimit());
    } catch (err) {
      window.alert(err.message || 'Күндік тест лимитін тексеру мүмкін болмады.');
      return;
    }
    if (dailyRemaining <= 0) {
      window.alert('Бүгінгі тест лимиті аяқталды. Ертең қайта тапсыра аласың.');
      return;
    }

    // Барлық сақталған күйді тексеру
    const saved = await loadAllSavedQuizzes();

    loading = true;
    finished = false;

    if (saved) {
      // Жалғастыру режимінде
      questions = saved.questions;
      answers = saved.answers || [];
      index = Math.min(saved.index, questions.length - 1);
      score = saved.score || 0;
      window.quizStartedAt = saved.startedAt;

      if (setupEl) setupEl.classList.add('hidden');
      if (card) card.classList.remove('hidden');
      if (resultEl) resultEl.classList.add('hidden');
      if (topicLabelEl) topicLabelEl.textContent = `${currentSubject} · ${currentTopic}`;
      setMsg('');
      loading = false;
      renderQuestion();
      return;
    }

    // Жаңа тест
    index = 0;
    score = 0;
    answers = [];
    selected = null;
    window.quizStartedAt = new Date().toISOString();

    if (setupEl) setupEl.classList.add('hidden');
    if (card) card.classList.remove('hidden');
    if (resultEl) resultEl.classList.add('hidden');
    if (questionEl) questionEl.textContent = '';
    if (answersEl) answersEl.innerHTML = '';
    if (counterEl) counterEl.textContent = '…';
    if (barEl) barEl.style.width = '0%';
    if (nextBtn) nextBtn.disabled = true;
    if (prevBtn) prevBtn.disabled = true;
    if (topicLabelEl) topicLabelEl.textContent = `${currentSubject} · ${currentTopic}`;
    setMsg(I18n.t('quiz.loading'));

    try {
      const data = await API.generateQuiz({ topic: currentTopic, subject: currentSubject, grade: currentGrade, count: QUIZ_COUNT, lang: 'kk' });
      questions = Array.isArray(data.questions) ? data.questions : [];
      if (!questions.length) throw new Error(I18n.t('tutor.error'));
      if (questions.length < 5) throw new Error(`AI тек ${questions.length} сұрақ құрды. Қайталап бастаңыз.`);
      setMsg('');
      loading = false;
      renderQuestion();
    } catch (err) {
      loading = false;
      if (card) card.classList.add('hidden');
      if (setupEl) setupEl.classList.remove('hidden');
      setMsg('');
      window.alert(err.message || I18n.t('tutor.error'));
    }
  }

  function renderQuestion() {
    const item = questions[index];
    if (!item) return;
    selected = null;
    finished = false;

    if (counterEl) counterEl.textContent = `${index + 1} / ${questions.length}`;
    if (barEl) barEl.style.width = `${((index + 1) / questions.length) * 100}%`;
    if (questionEl) questionEl.textContent = item.q;

    if (answersEl) {
      answersEl.innerHTML = item.options
        .map(
          (option, i) => `
          <button class="answer-option${answers[index] && answers[index].selected === i ? ' is-selected' : ''}" type="button" data-index="${i}">
            <span class="letter" aria-hidden="true">${['A', 'B', 'C', 'D'][i] || '?'}</span>
            <span class="text">${UiKit.escapeHtml(option)}</span>
          </button>`
        )
        .join('');
    }

    // Батырмалар күйі
    if (prevBtn) {
      prevBtn.disabled = index === 0;
    }
    if (nextBtn) {
      const hasAnswer = answers[index] !== undefined;
      nextBtn.disabled = !hasAnswer;
      const label = nextBtn.querySelector('span');
      if (label) label.textContent = index === questions.length - 1 ? I18n.t('quiz.finish') : I18n.t('quiz.next');
    }

    setMsg('');
  }

  function selectOption(button) {
    if (finished || loading) return;
    const chosen = Number(button.getAttribute('data-index'));
    if (!Number.isFinite(chosen)) return;

    selected = chosen;
    answersEl.querySelectorAll('.answer-option').forEach((btn) => {
      btn.classList.toggle('is-selected', btn === button);
    });

    const label = nextBtn && nextBtn.querySelector('span');
    if (label) label.textContent = index === questions.length - 1 ? I18n.t('quiz.finish') : I18n.t('quiz.next');
    if (nextBtn) nextBtn.disabled = false;
    setMsg('');
  }

  function showResult() {
    finished = true;
    const total = questions.length;
    const percent = Math.round((score / total) * 100);

    if (card) card.classList.add('hidden');
    if (resultEl) resultEl.classList.remove('hidden');

    if (resultScoreEl) resultScoreEl.textContent = `${percent}%`;

    let caption = I18n.t('quiz.result.try');
    let emoji = '📚';
    if (percent >= 90) {
      caption = I18n.t('quiz.result.excellent');
      emoji = '🏆';
    } else if (percent >= 70) {
      caption = I18n.t('quiz.result.good');
      emoji = '🎉';
    } else if (percent >= 50) {
      caption = I18n.t('quiz.result.fair');
      emoji = '👍';
    }

    if (resultCaptionEl) {
      resultCaptionEl.textContent = `${caption} · ${score}/${total} · ${I18n.t('quiz.result.caption')}`;
    }
    if (resultEmojiEl) resultEmojiEl.textContent = emoji;

    if (resultBreakdownEl) {
      resultBreakdownEl.innerHTML = answers
        .map(
          (item, i) => `
          <button class="badge ${item.correct ? 'badge-green' : 'badge-rose'}" type="button" data-explain="${i}" ${item.correct ? 'disabled' : ''}>
            ${i + 1}. ${item.correct ? '✓' : 'Неге қате?'}
          </button>`
        )
        .join('');
    }

    // серверге сақтау (аяқталған нәтиже)
    API.saveQuiz({ score, total, grade: currentGrade, subject: currentSubject, topic: currentTopic, answers })
      .then((res) => {
        if (res && res.progress) Shell.progress = res.progress;
        if (res && Number.isFinite(Number(res.remaining))) updateDailyLimit(res);
        // Capture quizId for shareable link
        if (res && res.entry && res.entry.id) {
          currentQuizId = res.entry.id;
          window.quizCurrentId = res.entry.id;
        }
        clearQuizState(currentQuizId); // аяқталған тесттің күйін тазалау
        renderHistory();
        // Ойын тарихына да жазамыз
        const progress = Shell.progress;
        if (progress && Array.isArray(progress.gameHistory)) {
          const latest = progress.gameHistory.find((g) => g.type === 'quiz' && g.total === total && Math.abs(g.score - score) < 0.01);
          if (!latest) {
            const userId = Shell.user && Shell.user.id ? Shell.user.id : '';
            API.saveGameHistory({ type: 'quiz', title: `${currentSubject} · ${currentTopic}`, score, total, result: `Баға: ${currentGrade}`, quizId: currentQuizId, userId }).catch(() => {});
          }
        }
      })
      .catch((err) => {
        const saved = document.getElementById('resultSaved');
        if (saved) saved.textContent = err.message || 'Нәтижені сақтау мүмкін болмады.';
        if (err.status === 429) {
          dailyRemaining = 0;
          updateDailyLimit({ remaining: 0, completedToday: DAILY_QUIZ_LIMIT, limit: DAILY_QUIZ_LIMIT });
        }
      });
  }

  function next() {
    if (selected === null || loading) return;

    const item = questions[index];
    const isCorrect = selected === item.correct;
    answers[index] = {
      selected,
      correct: isCorrect,
      correctIndex: item.correct,
      question: item.q,
      options: item.options
    };
    if (isCorrect) score += 1;

    // Күйді сақтау (auto-save on every answer)
    saveQuizState(currentQuizId);

    if (index < questions.length - 1) {
      index += 1;
      renderQuestion();
      return;
    }
    showResult();
  }

  function prev() {
    if (loading || finished) return;
    if (index > 0) {
      index -= 1;
      selected = answers[index] ? answers[index].selected : null;
      renderQuestion();
    }
  }

  function restart() {
    // қайта тапсыру = модельден жаңа сұрақтар алу
    clearQuizState(currentQuizId);
    loadQuestions();
  }

    /* ---------------------------------------------------- тарихты көрсету */
  async function renderHistory() {
    if (!historyEl || !historyListEl) return;
    const progress = Shell.progress;
    if (!progress) {
      historyEl.classList.add('hidden');
      return;
    }

    // Combine completed and in-progress quizzes
    const completed = Array.isArray(progress.quizzes) ? progress.quizzes.slice(0, 20) : [];
    let allQuizzes = [...completed];

    // Fetch in-progress from API
    try {
      const data = await apiGet('/api/quiz/current');
      const inProgress = Array.isArray(data.currentQuizzes) ? data.currentQuizzes : [];
      for (const qp of inProgress) {
        if (!allQuizzes.some((q) => q.id === qp.id)) {
          allQuizzes.push({
            ...qp,
            score: qp.score || 0,
            total: qp.questions?.length || 0,
            date: qp.startedAt || new Date().toISOString(),
            percent: qp.questions?.length ? Math.round(((qp.score || 0) / qp.questions.length) * 100) : 0
          });
        }
      }
      window._inProgressIds = new Set(inProgress.map((q) => q.id));
    } catch (err) {
      console.warn('[quiz] прогресті жүктеу сәтсіз:', err.message);
    }

    allQuizzes.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

    if (!allQuizzes.length) {
      historyEl.classList.add('hidden');
      return;
    }
    historyEl.classList.remove('hidden');
    historyListEl.innerHTML = allQuizzes.map((quiz) => {
      const date = new Date(quiz.date);
      const dateLabel = Number.isNaN(date.getTime()) ? 'Күні белгісіз' : date.toLocaleDateString();
      const percent = quiz.total ? Math.round((quiz.score / quiz.total) * 100) : 0;
      const gradeLabel = quiz.grade ? quiz.grade + '-сынып' : '';
      const subjectLabel = quiz.subject || '';
      const topicLabel = quiz.topic || '';
      const isRunning = window._inProgressIds?.has(quiz.id) || false;
      const quizUrl = '/quiz/' + quiz.id;
      return '<article class="quiz-history-item" data-quiz-id="' + quiz.id + '">'
        + '<div class="quiz-history-head">'
        + '<span class="quiz-history-date">' + dateLabel + '</span>'
        + '<span class="quiz-history-score">' + percent + '% (' + quiz.score + '/' + quiz.total + ')</span>'
        + '</div>'
        + '<div class="quiz-history-meta">'
        + '<span>' + gradeLabel + '</span>'
        + '<span>' + subjectLabel + '</span>'
        + '<span>' + topicLabel + '</span>'
        + '</div>'
        + '<div class="quiz-history-actions">'
        + (isRunning ? '<button class="btn quiz-history-continue" type="button" data-quiz-id="' + quiz.id + '" data-grade="' + (quiz.grade || '') + '" data-subject="' + UiKit.escapeHtml(subjectLabel) + '" data-topic="' + UiKit.escapeHtml(topicLabel) + '">Жалғастыру →</button>' : '<a class="btn quiz-history-link" href="' + quizUrl + '" target="_blank">Сілтеме</a>')
        + '<button class="btn quiz-history-open" type="button" data-quiz-id="' + quiz.id + '">Жауаптарды көру</button>'
        + '</div>'
        + '<div class="quiz-history-detail hidden" id="quizDetail-' + quiz.id + '"></div>'
        + '</article>';
    }).join('');
  }
/* ---------------------------------------------------- тарихтан жалғастыру / жауаптарды көру */
  if (historyListEl) {
    historyListEl.addEventListener('click', async (event) => {
      const continueBtn = event.target.closest('.quiz-history-continue');
      if (continueBtn) {
        const quizId = continueBtn.dataset.quizId;
        const grade = Number(continueBtn.dataset.grade);
        const subject = continueBtn.dataset.subject;
        const topic = continueBtn.dataset.topic;
        continueBtn.disabled = true;
        continueBtn.textContent = 'Жүктелуде…';
        try {
          const data = await apiGet(`/api/progress/quiz/${quizId}`);
          const quiz = data.quiz;
          if (quiz && quiz.questions && quiz.answers) {
            // Set up the exact same test state
            currentGrade = grade;
            currentSubject = subject;
            currentTopic = topic;
            questions = quiz.questions.map(q => ({ q: q.q, options: q.options, correct: q.correct }));
            answers = quiz.answers.map(a => ({
              selected: a.selected,
              correct: a.correct,
              correctIndex: a.correctIndex,
              question: a.question,
              options: a.options
            }));
            index = quiz.answers.findIndex(a => a.selected === undefined);
            if (index === -1) index = quiz.answers.length - 1;
            score = quiz.answers.filter(a => a.correct).length;
            window.quizStartedAt = quiz.startedAt || new Date().toISOString();

            // Update UI to match the resumed test
            if (gradesEl) gradesEl.querySelectorAll('.quiz-grade').forEach(btn => {
              btn.classList.toggle('is-selected', Number(btn.dataset.grade) === grade);
            });
            if (subjectsEl) subjectsEl.innerHTML = '';
            if (topicsWrapEl) topicsWrapEl.classList.remove('hidden');
            if (topicsTitleEl) topicsTitleEl.textContent = `${subject} · ${grade}-сынып тақырыптары`;
            if (topicsEl) {
              topicsEl.innerHTML = '';
              const button = document.createElement('button');
              button.type = 'button';
              button.className = 'quiz-topic-option is-selected';
              button.textContent = topic;
              topicsEl.appendChild(button);
            }
            if (startBtn) startBtn.disabled = dailyRemaining <= 0;

            if (setupEl) setupEl.classList.add('hidden');
            if (card) card.classList.remove('hidden');
            if (resultEl) resultEl.classList.add('hidden');
            if (topicLabelEl) topicLabelEl.textContent = `${subject} · ${topic}`;
            setMsg('');
            renderQuestion();
          }
        } catch (err) {
          continueBtn.disabled = false;
          continueBtn.textContent = 'Жалғастыру →';
          window.alert('Тестті жалғастыру мүмкін болмады: ' + (err.message || ''));
        }
        return;
      }

      const openBtn = event.target.closest('.quiz-history-open');
      if (openBtn) {
        const quizId = openBtn.dataset.quizId;
        const detailEl = document.getElementById(`quizDetail-${quizId}`);
        if (!detailEl) return;

        if (detailEl.classList.contains('hidden')) {
          openBtn.textContent = 'Жүктелуде…';
          try {
            const data = await apiGet(`/api/progress/quiz/${quizId}`);
            const quiz = data.quiz;
            if (quiz && quiz.answers) {
              detailEl.innerHTML = quiz.answers.map((item, i) => `
                <div class="quiz-answer-detail ${item.correct ? 'correct' : 'incorrect'}">
                  <strong>${i + 1}. ${UiKit.escapeHtml(item.question)}</strong>
                  <div class="answer-row">
                    <span class="${item.correct ? 'correct-label' : 'selected-label'}">
                      Сіздің жауабыңыз: ${UiKit.escapeHtml(item.options[item.selected] || '—')}
                    </span>
                    ${!item.correct ? `<span class="correct-label">Дұрыс: ${UiKit.escapeHtml(item.options[item.correctIndex] || '—')}</span>` : ''}
                  </div>
                </div>`).join('');
              detailEl.classList.remove('hidden');
              openBtn.textContent = 'Жауаптарды жасыру';
            }
          } catch (err) {
            detailEl.textContent = 'Жауаптарды жүктеу мүмкін болмады.';
            openBtn.textContent = 'Қайталап көру';
          }
        } else {
          detailEl.classList.add('hidden');
          openBtn.textContent = 'Жауаптарды көру';
        }
      }
    });
  }

  if (answersEl) {
    answersEl.addEventListener('click', (event) => {
      const button = event.target.closest('.answer-option');
      if (button) selectOption(button);
    });
  }

  if (nextBtn) nextBtn.addEventListener('click', next);
  if (prevBtn) prevBtn.addEventListener('click', prev);
  if (retryBtn) retryBtn.addEventListener('click', restart);
  if (startBtn) startBtn.addEventListener('click', loadQuestions);

  if (resultBreakdownEl) resultBreakdownEl.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-explain]');
    if (!button || button.disabled) return;
    const item = answers[Number(button.dataset.explain)];
    if (!item) return;
    button.disabled = true;
    button.textContent = 'Түсіндіріп жатыр…';
    try {
      const data = await API.explainQuiz({
        question: item.question,
        selected: item.options[item.selected] || '',
        correct: item.options[item.correctIndex] || '',
        topic: currentTopic,
        lang: 'kk'
      });
      const box = document.createElement('p');
      box.className = 'quiz-explanation';
      box.textContent = data.explanation;
      button.insertAdjacentElement('afterend', box);
      button.textContent = 'Түсіндірілді';
    } catch (err) {
      button.disabled = false;
      button.textContent = 'Қайталап көру';
    }
  });

  function chooseSubject(subject) {
    currentSubject = subject.name;
    currentTopic = '';
    if (topicsWrapEl) topicsWrapEl.classList.remove('hidden');
    if (topicsTitleEl) topicsTitleEl.textContent = `${subject.name} · ${currentGrade}-сынып тақырыптары`;
    if (startBtn) startBtn.disabled = true;
    if (subjectsEl) subjectsEl.querySelectorAll('.quiz-subject').forEach((button) => {
      button.classList.toggle('is-selected', button.dataset.subject === subject.name);
    });
    if (!topicsEl) return;
    topicsEl.innerHTML = '';
    subject.topics.forEach((topic) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quiz-topic-option';
      button.textContent = topic;
      button.addEventListener('click', () => {
        currentTopic = topic;
        topicsEl.querySelectorAll('.quiz-topic-option').forEach((item) => item.classList.toggle('is-selected', item === button));
        if (startBtn) startBtn.disabled = dailyRemaining <= 0;
      });
      topicsEl.appendChild(button);
    });
  }

  function chooseGrade(grade) {
    currentGrade = grade;
    currentSubject = null;
    currentTopic = '';
    if (topicsWrapEl) topicsWrapEl.classList.add('hidden');
    if (startBtn) startBtn.disabled = true;
    if (gradesEl) gradesEl.querySelectorAll('.quiz-grade').forEach((button) => {
      button.classList.toggle('is-selected', Number(button.dataset.grade) === grade);
    });
    if (!subjectsEl) return;
    subjectsEl.innerHTML = '';
    (window.GRADE_TOPICS[grade] || []).forEach((subject) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quiz-subject';
      button.dataset.subject = subject.name;
      button.innerHTML = `<strong>${UiKit.escapeHtml(subject.name)}</strong><small>${subject.topics.length} тақырып</small>`;
      button.addEventListener('click', () => chooseSubject(subject));
      subjectsEl.appendChild(button);
    });
  }

  if (gradesEl) {
    Object.keys(window.GRADE_TOPICS).map(Number).sort((a, b) => a - b).forEach((grade) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'quiz-grade';
      button.dataset.grade = String(grade);
      button.textContent = `${grade}-сынып`;
      button.addEventListener('click', () => chooseGrade(grade));
      gradesEl.appendChild(button);
    });
  }

  if (presetTopic && topicsWrapEl && startBtn) {
    currentGrade = Number.isInteger(presetGrade) && presetGrade >= 5 && presetGrade <= 11 ? presetGrade : 9;
    currentSubject = String(preset.get('subject') || 'Жалпы білім');
    currentTopic = presetTopic;
    topicsWrapEl.classList.remove('hidden');
    if (topicsTitleEl) topicsTitleEl.textContent = `Конспекттен алынған тақырып`;
    if (topicsEl) topicsEl.innerHTML = `<p class="note-value">${UiKit.escapeHtml(presetTopic)}</p>`;
    startBtn.disabled = dailyRemaining <= 0;
  }

  /* ---------------------------------------------------- загрузить по ID из URL */
  async function loadQuizById(quizId) {
    if (!quizId || !card || !resultEl || !setupEl) return false;
    try {
      const data = await apiGet(`/api/progress/quiz/${quizId}`);
      if (!data || !data.quiz) return false;

      currentQuizId = quizId;
      window.quizCurrentId = quizId;

      const quiz = data.quiz;
      if (!quiz.answers || !quiz.answers.length) return false;

      // Decode saved state
      questions = quiz.questions.map(q => ({ q: q.q, options: q.options, correct: q.correct }));
      answers = quiz.answers.map(a => ({
        selected: a.selected,
        correct: a.correct,
        correctIndex: a.correctIndex,
        question: a.question,
        options: a.options
      }));
      currentGrade = quiz.grade;
      currentSubject = quiz.subject;
      currentTopic = quiz.topic;

      if (data.isInProgress && data.currentState) {
        // Resume in-progress quiz
        index = Math.min(data.currentState.index, questions.length - 1);
        score = data.currentState.score || 0;
        window.quizStartedAt = data.currentState.startedAt;
        finished = false;
        if (setupEl) setupEl.classList.add('hidden');
        if (card) card.classList.remove('hidden');
        if (resultEl) resultEl.classList.add('hidden');
        if (topicLabelEl) topicLabelEl.textContent = `${currentSubject} · ${currentTopic}`;
        setMsg(I18n.t('quiz.resuming') || 'Восстанавливаю…');
        renderQuestion();
        return true;
      } else {
        // Completed quiz — show results
        index = questions.length - 1;
        score = quiz.answers.filter(a => a.correct).length;
        finished = true;
        if (setupEl) setupEl.classList.add('hidden');
        if (card) card.classList.add('hidden');
        if (resultEl) resultEl.classList.remove('hidden');
        showResultStatic(quiz);
        return true;
      }
    } catch (err) {
      console.warn('[quiz] загрузка по ID не удалась:', err.message);
      return false;
    }
  }

  function showResultStatic(quiz) {
    const total = quiz.total || quiz.answers?.length || 1;
    const percent = Math.round((quiz.score / total) * 100);
    if (resultScoreEl) resultScoreEl.textContent = `${percent}%`;

    let caption = I18n.t('quiz.result.try');
    let emoji = '📚';
    if (percent >= 90) { caption = I18n.t('quiz.result.excellent'); emoji = '🏆'; }
    else if (percent >= 70) { caption = I18n.t('quiz.result.good'); emoji = '🎉'; }
    else if (percent >= 50) { caption = I18n.t('quiz.result.fair'); emoji = '👍'; }

    if (resultCaptionEl) resultCaptionEl.textContent = `${caption} · ${quiz.score}/${total} · ${I18n.t('quiz.result.caption')}`;
    if (resultEmojiEl) resultEmojiEl.textContent = emoji;
    if (retryBtn) retryBtn.disabled = true;

    // breakdown
    if (resultBreakdownEl) {
      resultBreakdownEl.innerHTML = (quiz.answers || []).map((item, i) => `
          <button class="badge ${item.correct ? 'badge-green' : 'badge-rose'}" type="button" data-explain="${i}" disabled>
            ${i + 1}. ${item.correct ? '✓' : 'Неге қате?'}
          </button>`
        ).join('');
    }

    // Shareable link
    const savedEl = document.getElementById('resultSaved');
    const url = `${location.origin}/quiz/${currentQuizId}`;
    const linkText = savedEl ? savedEl.querySelector('.result-link-text') : null;
    const copyBtn = savedEl ? savedEl.querySelector('.result-copy-btn') : null;
    if (savedEl) {
      if (!linkText) {
        const span = document.createElement('span');
        span.className = 'result-link-text';
        span.style.display = 'block';
        span.style.fontSize = '0.85em';
        span.style.opacity = '0.75';
        span.textContent = url;
        savedEl.appendChild(span);
      }
      if (!copyBtn) {
        const btn = document.createElement('button');
        btn.className = 'btn result-copy-btn';
        btn.type = 'button';
        btn.textContent = I18n.t('quiz.url.copy') || 'Скопировать ссылку';
        btn.addEventListener('click', () => {
          navigator.clipboard.writeText(url).then(() => {
            btn.textContent = I18n.t('quiz.url.copied') || 'Скопировано!';
            setTimeout(() => { btn.textContent = I18n.t('quiz.url.copy') || 'Скопировать ссылку'; }, 2000);
          }).catch(() => { btn.textContent = 'Ошибка'; });
        });
        savedEl.appendChild(btn);
      }
    }
  }

  /* ---------------------------------------------------------- boot */
  (async function boot() {
    const session = await Shell.init('quiz');
    if (!session) return;
    try {
      updateDailyLimit(await API.quizDailyLimit());
    } catch (err) {
      if (dailyLimitEl) dailyLimitEl.textContent = 'Күндік тест лимитін тексеру мүмкін болмады.';
    }

    Shell.onRefresh = () => {
      if (finished || loading) return;
      const label = nextBtn && nextBtn.querySelector('span');
      if (label && selected !== null) {
        label.textContent = index === questions.length - 1 ? I18n.t('quiz.finish') : I18n.t('quiz.next');
      }
      if (prevBtn) prevBtn.disabled = index === 0;
      // Re-render history to update continue/view buttons
      renderHistory().catch(() => {});
    };

    // Попробуем загрузить по ID из URL
    if (currentQuizId) {
      const loaded = await loadQuizById(currentQuizId);
      if (loaded) return; // режим просмотра/возобновления активен
    }

    // Если есть сохранённые тесты, показываем их в истории сразу
    await renderHistory();

    // Обычный поток: пресет или выбор
    if (presetTopic && topicsWrapEl && startBtn) {
      currentGrade = Number.isInteger(presetGrade) && presetGrade >= 5 && presetGrade <= 11 ? presetGrade : 9;
      currentSubject = String(preset.get('subject') || 'Жалпы білім');
      currentTopic = presetTopic;
      topicsWrapEl.classList.remove('hidden');
      if (topicsTitleEl) topicsTitleEl.textContent = `Конспекттен алынған тақырып`;
      if (topicsEl) topicsEl.innerHTML = `<p class="note-value">${UiKit.escapeHtml(presetTopic)}</p>`;
      startBtn.disabled = dailyRemaining <= 0;
    }
  })();
})();