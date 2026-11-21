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
  const resultEl = document.getElementById('quizResult');
  const resultScoreEl = document.getElementById('resultScore');
  const resultCaptionEl = document.getElementById('resultCaption');
  const resultEmojiEl = document.getElementById('resultEmoji');
  const resultBreakdownEl = document.getElementById('resultBreakdown');
  const retryBtn = document.getElementById('retryQuiz');
  const dailyLimitEl = document.getElementById('quizDailyLimit');

  let index = 0;
  let selected = null;
  let score = 0;
  let answers = [];
  let finished = false;
  let loading = false;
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

  function setMsg(text) {
    if (msgEl) msgEl.textContent = text || '';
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
    loading = true;
    finished = false;
    index = 0;
    score = 0;
    answers = [];
    selected = null;

    if (setupEl) setupEl.classList.add('hidden');
    if (card) card.classList.remove('hidden');
    if (resultEl) resultEl.classList.add('hidden');
    if (questionEl) questionEl.textContent = '';
    if (answersEl) answersEl.innerHTML = '';
    if (counterEl) counterEl.textContent = '…';
    if (barEl) barEl.style.width = '0%';
    if (nextBtn) nextBtn.disabled = true;
    if (topicLabelEl) topicLabelEl.textContent = `${currentSubject} · ${currentTopic}`;
    setMsg(I18n.t('quiz.loading'));

    try {
      const data = await API.generateQuiz({ topic: currentTopic, subject: currentSubject, grade: currentGrade, count: QUIZ_COUNT, lang: 'kk' });
      questions = Array.isArray(data.questions) ? data.questions : [];
      if (!questions.length) throw new Error(I18n.t('tutor.error'));
      // Модель кейде 15 сұрақтың бәрін құра алмайды. Қолда бар сұрақтарды
      // жоғалтпаймыз — тест соған қарай құрылады.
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
          <button class="answer-option" type="button" data-index="${i}">
            <span class="letter" aria-hidden="true">${['A', 'B', 'C', 'D'][i] || '?'}</span>
            <span class="text">${UiKit.escapeHtml(option)}</span>
          </button>`
        )
        .join('');
    }

    if (nextBtn) {
      nextBtn.disabled = true;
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

    // серверге сақтау
    API.saveQuiz({ score, total, grade: currentGrade, subject: currentSubject, topic: currentTopic, answers })
      .then((res) => {
        if (res && res.progress) Shell.progress = res.progress;
        if (res && Number.isFinite(Number(res.remaining))) updateDailyLimit(res);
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
    answers.push({
      selected,
      correct: isCorrect,
      correctIndex: item.correct,
      question: item.q,
      options: item.options
    });
    if (isCorrect) score += 1;

    if (index < questions.length - 1) {
      index += 1;
      renderQuestion();
      return;
    }
    showResult();
  }

  function restart() {
    // қайта тапсыру = модельден жаңа сұрақтар алу
    loadQuestions();
  }

  if (answersEl) {
    answersEl.addEventListener('click', (event) => {
      const button = event.target.closest('.answer-option');
      if (button) selectOption(button);
    });
  }

  if (nextBtn) nextBtn.addEventListener('click', next);
  if (retryBtn) retryBtn.addEventListener('click', restart);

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

  if (startBtn) startBtn.addEventListener('click', loadQuestions);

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
      // тек батырма жазуын жаңартамыз, сұрақты қайта салмаймыз
      const label = nextBtn && nextBtn.querySelector('span');
      if (label && selected !== null) {
        label.textContent = index === questions.length - 1 ? I18n.t('quiz.finish') : I18n.t('quiz.next');
      }
    };

    // Алдымен пән мен тақырып таңдалады.
  })();
})();
