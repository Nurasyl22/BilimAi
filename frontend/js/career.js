'use strict';

(function () {
  const QUESTIONS = [
    ['hands', 'Құрал-жабдықты жинап, бір нәрсені өз қолыңмен құрастыру.'],
    ['people', 'Біреуге қиын тақырыпты түсіндіріп, үйренуіне көмектесу.'],
    ['research', 'Қызық сұрақтың жауабын кітаптан не деректен іздеу.'],
    ['creative', 'Сурет, мәтін, видео не музыка арқылы жаңа ой жеткізу.'],
    ['lead', 'Ортақ мақсатқа жету үшін топтың жұмысын ұйымдастыру.'],
    ['order', 'Ақпаратты реттеп, жоспар мен кесте жасағанды ұнату.'],
    ['research', 'Тәжірибе жасап, нәтижесін салыстырып қорытынды шығару.'],
    ['hands', 'Техника немесе құрылғы істемей қалса, себебін тауып жөндеу.'],
    ['creative', 'Бір мәселені шешудің өзгеше жолдарын ойлап табу.'],
    ['people', 'Адамдардың көңіл күйін байқап, оларды мұқият тыңдау.'],
    ['order', 'Сандарды тексеріп, қатені байқап, дәл есептегенді ұнату.'],
    ['lead', 'Идеяңды өзгелерге ұсынып, оларды бірге әрекет етуге ынталандыру.'],
    ['hands', 'Табиғатта, зертханада немесе шеберханада тәжірибелік жұмыс істеу.'],
    ['research', 'Күрделі мәселені бөліктерге бөліп, логикамен шешу.'],
    ['people', 'Балаларға, қарттарға немесе көмекке мұқтаж адамдарға қамқор болу.'],
    ['order', 'Құжаттар, тапсырмалар және мерзімдер тәртіппен тұрғанын ұнату.'],
    ['lead', 'Жобаға мақсат қойып, жұмысты бөліп, нәтижесіне жауап беру.'],
    ['creative', 'Таныс нәрсеге өз стиліңді қосып, жаңа дизайн ойлап табу.'],
    ['research', 'Әртүрлі дереккөзді салыстырып, ақпараттың дұрыстығын анықтау.'],
    ['hands', 'Ғимарат, жол, құрылғы немесе цифрлық жүйенің қалай жұмыс істейтінін түсіну.'],
    ['order', 'Қателеспеу үшін әр қадамды мұқият тексеру.'],
    ['people', 'Келіспей қалған екі адамға ортақ шешім табуға көмектесу.'],
    ['creative', 'Сахнаға шығу, таныстырылым жасау немесе туындыңды көрсету.'],
    ['lead', 'Мүмкіндіктерді бағалап, жауапкершілікпен шешім қабылдау.']
  ].map(([category, text]) => ({ category, text }));

  const CATEGORIES = {
    hands: { name: 'Практика және техника', icon: '🛠️', color: 'blue', description: 'Құрастыру, жөндеу, техниканы пайдалану және нақты міндеттерді шешу қызықтырады.', jobs: [
      ['Инженер', 'Құрылғыларды, ғимараттарды немесе жүйелерді жобалап, сынайды.', 'Математика · Физика · Информатика'],
      ['Бағдарламашы', 'Қосымша, сайт және цифрлық құралдарды жасап, жақсартады.', 'Математика · Информатика'],
      ['Архитектор', 'Ғимараттарды жобалап, кеңістікті әдемі әрі ыңғайлы ұйымдастырады.', 'Математика · Сурет · Физика'],
      ['Робототехника маманы', 'Роботтар мен автоматтандырылған құрылғыларды құрастырып, бағдарламалайды.', 'Физика · Информатика'],
      ['Агроном', 'Өсімдіктерді өсіру, топырақ және ауыл шаруашылығы технологияларымен айналысады.', 'Биология · Химия · География']
    ] },
    research: { name: 'Зерттеу және талдау', icon: '🔎', color: 'violet', description: 'Сұрақ қою, дерек жинау, заңдылық табу және дәлелге сүйеніп қорытынды жасау ұнайды.', jobs: [
      ['Дәрігер', 'Адам денсаулығын зерттеп, аурудың алдын алу мен емдеуге көмектеседі.', 'Биология · Химия'],
      ['Деректер талдаушысы', 'Ақпарат пен сандардан заңдылық тауып, шешім қабылдауға негіз дайындайды.', 'Математика · Информатика'],
      ['Биолог', 'Тірі ағзаларды, табиғат пен экожүйелерді зерттейді.', 'Биология · Химия · География'],
      ['Зерттеуші-химик', 'Заттардың қасиетін зерттеп, жаңа материалдар жасауға қатысады.', 'Химия · Физика'],
      ['Психолог-зерттеуші', 'Адамның ойлауын, сезімін және мінез-қулқын зерттейді.', 'Биология · Қоғамтану · Тіл']
    ] },
    creative: { name: 'Шығармашылық және идея', icon: '🎨', color: 'orange', description: 'Жаңа идея ойлап табу, көркем дүние жасау және ойды ерекше жеткізу шабыттандырады.', jobs: [
      ['Графикалық дизайнер', 'Брендке, жарнамаға және цифрлық өнімдерге көрнекі дизайн жасайды.', 'Сурет · Информатика'],
      ['Интерьер дизайнері', 'Үй мен қоғамдық орындарды әдемі, қолайлы етіп жобалайды.', 'Сурет · Математика'],
      ['Журналист', 'Оқиғаларды зерттеп, маңызды ақпаратты түсінікті түрде жеткізеді.', 'Тіл · Әдебиет · Тарих'],
      ['Видео продюсер', 'Видео идеясынан бастап түсіру мен монтажға дейінгі процесті ұйымдастырады.', 'Тіл · Информатика · Өнер'],
      ['Аниматор', 'Кейіпкерлер мен оқиғаларға қозғалыс беріп, анимация жасайды.', 'Сурет · Информатика']
    ] },
    people: { name: 'Адамдарға көмектесу', icon: '🤝', color: 'green', description: 'Тыңдау, үйрету, қолдау көрсету және адамдардың дамуына үлес қосу маңызды.', jobs: [
      ['Мұғалім', 'Оқушыларға білім беріп, қабілетін дамытуға жол ашады.', 'Таңдаған пәні · Тіл'],
      ['Психолог', 'Адамдарға сезімін түсінуге, қиындықты жеңуге және өзіне сенуге көмектеседі.', 'Биология · Қоғамтану'],
      ['Физиотерапевт', 'Жаттығу арқылы адамның қозғалысын және денсаулығын қалпына келтіруге көмектеседі.', 'Биология · Дене шынықтыру'],
      ['Логопед', 'Сөйлеу мен тіл дағдыларын дамытуға көмектеседі.', 'Тіл · Биология'],
      ['Әлеуметтік қызметкер', 'Адамдар мен отбасыларға қажетті қолдау мен қызметтерді табуға көмектеседі.', 'Қоғамтану · Тіл']
    ] },
    lead: { name: 'Көшбасшылық және кәсіп', icon: '🚀', color: 'rose', description: 'Мақсат қою, адамдарды біріктіру, бастама көтеру және шешім қабылдау қызықтырады.', jobs: [
      ['Кәсіпкер', 'Жаңа өнім не қызмет жасап, оны дамыту үшін команда мен ресурстарды біріктіреді.', 'Математика · Экономика · Тіл'],
      ['Жоба менеджері', 'Команданың жоспарын, уақытын және нәтижесін үйлестіреді.', 'Математика · Тіл · Информатика'],
      ['Заңгер', 'Заңды зерттеп, адамдар мен ұйымдардың құқықтарын қорғауға көмектеседі.', 'Тарих · Қоғамтану · Тіл'],
      ['Маркетолог', 'Адамдарға қандай өнім қажет екенін зерттеп, оны таныстыру жолын ойлайды.', 'Математика · Тіл · Информатика'],
      ['Дипломат', 'Елдер мен ұйымдар арасында келіссөз жүргізіп, ортақ шешім табуға атсалысады.', 'Тарих · География · Тілдер']
    ] },
    order: { name: 'Жүйелілік және дәлдік', icon: '📊', color: 'teal', description: 'Ақпаратты реттеу, жоспарлау, есептеу және жұмысты ұқыпты аяқтау ұнайды.', jobs: [
      ['Қаржы маманы', 'Бюджет, шығын және қаржылық жоспарларды есептеп, талдайды.', 'Математика · Экономика'],
      ['Бухгалтер', 'Төлемдер мен есептерді дәл жүргізіп, қаржылық тәртіпті бақылайды.', 'Математика · Информатика'],
      ['Логист', 'Тауар мен ресурстың қажетті жерге, уақытында жеткізілуін жоспарлайды.', 'Математика · География · Информатика'],
      ['Сапа маманы', 'Өнім мен процестің талапқа сай, қатесіз орындалуын тексереді.', 'Математика · Химия · Информатика'],
      ['Ақпарат маманы', 'Деректерді жүйелеп, адамдарға қажетті мәліметті табуға көмектеседі.', 'Тіл · Информатика · Тарих']
    ] }
  };

  const intro = document.getElementById('careerIntro');
  const assessment = document.getElementById('careerAssessment');
  const results = document.getElementById('careerResults');
  const questionEl = document.getElementById('careerQuestion');
  const answersEl = document.getElementById('careerAnswers');
  const nextBtn = document.getElementById('careerNext');
  const backBtn = document.getElementById('careerBack');
  const answerLabels = ['Мүлде қызық емес', 'Онша қызық емес', 'Білмеймін', 'Қызық', 'Өте қызық'];
  let answers = Array(QUESTIONS.length).fill(0);
  let index = 0;
  let history = [];
  let saving = false;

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

  function showAssessment() {
    intro.classList.add('hidden');
    results.classList.add('hidden');
    assessment.classList.remove('hidden');
    renderQuestion();
    questionEl.focus({ preventScroll: true });
  }

  function renderQuestion() {
    const { category: categoryKey, text } = QUESTIONS[index] || QUESTIONS[0];
    const category = CATEGORIES[categoryKey] || { name: 'Қызығушылық бағыты', icon: '🎓' };
    questionEl.textContent = text;
    document.getElementById('careerStepLabel').textContent = `${index + 1} / ${QUESTIONS.length} сұрақ`;
    const percent = Math.round(((index + 1) / QUESTIONS.length) * 100);
    document.getElementById('careerPercent').textContent = `${percent}%`;
    document.getElementById('careerProgressBar').style.width = `${percent}%`;
    document.getElementById('careerCategoryLabel').textContent = `${category.icon} ${category.name}`;
    answersEl.innerHTML = '';
    answerLabels.forEach((label, answerIndex) => {
      const value = answerIndex + 1;
      const choice = document.createElement('label');
      choice.className = `career-answer${answers[index] === value ? ' is-selected' : ''}`;
      choice.dataset.careerValue = String(value);
      choice.innerHTML = `<input type="radio" name="careerAnswer" value="${value}"${answers[index] === value ? ' checked' : ''}><span class="career-answer-number">${value}</span><span>${label}</span>`;
      answersEl.appendChild(choice);
    });
    backBtn.disabled = index === 0;
    nextBtn.disabled = false;
    nextBtn.textContent = index === QUESTIONS.length - 1 ? 'Нәтижені көру →' : 'Келесі →';
    document.getElementById('careerAnswerHint').textContent = answers[index] ? 'Жауабың сақталды.' : 'Жалғастыру үшін бір жауап таңда.';
  }

  function renderHistory() {
    const panel = document.getElementById('careerHistoryPanel');
    const list = document.getElementById('careerHistoryList');
    const count = document.getElementById('careerHistoryCount');
    if (!panel || !list || !count) return;
    panel.classList.toggle('hidden', history.length === 0);
    count.textContent = history.length ? `${history.length} нәтиже` : '';
    list.innerHTML = history.map((item) => {
      const top = Object.entries(item.totals).filter(([key]) => CATEGORIES[key]).sort((a, b) => b[1] - a[1]).slice(0, 3);
      const date = new Date(item.completedAt);
      const dateLabel = Number.isNaN(date.getTime()) ? 'Күні белгісіз' : date.toLocaleDateString();
      const careers = Array.isArray(item.careerNames) ? item.careerNames : getRecommendedCareers(item.totals);
      return `<article class="career-history-item"><div class="career-history-date">${dateLabel}</div><div class="career-history-directions">${top.map(([key]) => `<span>${CATEGORIES[key].icon} ${CATEGORIES[key].name}</span>`).join('')}</div><button class="btn career-history-open" type="button" data-history-id="${UiKit.escapeHtml(String(item.id))}">Нәтижені ашу →</button><div class="career-history-jobs"><strong>Ұсынылған мамандықтар:</strong><div>${careers.map((name) => `<span>${UiKit.escapeHtml(String(name))}</span>`).join('')}</div></div></article>`;
    }).join('');
  }

  function getRecommendedCareers(totals) {
    return Object.entries(totals || {}).filter(([key]) => CATEGORIES[key])
      .sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 3)
      .flatMap(([key]) => CATEGORIES[key].jobs.map(([name]) => name));
  }

  function showResults(totals, recordResult = false) {
    if (!totals) {
      totals = Object.fromEntries(Object.keys(CATEGORIES).map((key) => [key, 0]));
      QUESTIONS.forEach((question, questionIndex) => { totals[question.category] += answers[questionIndex]; });
    }
    const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([key, score]) => ({ key, score, ...CATEGORIES[key] }));
    const top = ranked.slice(0, 3);
    document.getElementById('careerTopResults').innerHTML = top.map((item, rank) => `
      <article class="career-top-card career-tone-${item.color}">
        <div class="career-top-meta"><span>${rank === 0 ? 'САҒАН ЕҢ ЖАҚЫН' : `${rank + 1}-ОРЫН`}</span><strong>${item.score}/20</strong></div>
        <div class="career-top-title"><span aria-hidden="true">${item.icon}</span><h3>${item.name}</h3></div>
        <p>${item.description}</p><div class="career-score-track"><span style="width:${item.score * 5}%"></span></div>
      </article>`).join('');
    document.getElementById('careerJobs').innerHTML = top.map((category, rank) => `
      <section class="career-job-group"><div class="career-job-group-head"><span>${category.icon}</span><div><h3>${rank + 1}. ${category.name}</h3><p>${category.score}/20 ұпай · ${category.description}</p></div></div>
        <div class="career-job-grid">${category.jobs.map(([name, description, subjects]) => `
          <article class="career-job-card"><h4>${name}</h4><p>${description}</p><small><b>Мектепте көңіл бөл:</b> ${subjects}</small></article>`).join('')}
        </div></section>`).join('');
    assessment.classList.add('hidden');
    intro.classList.add('hidden');
    results.classList.remove('hidden');
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function saveStateToServer() {
    if (saving) return;
    saving = true;
    try {
      await apiPost('/api/career', {
        action: 'save_state',
        answers,
        index
      });
    } catch (err) {
      console.warn('[career] күй сақтау сәтсіз:', err.message);
    } finally {
      saving = false;
    }
  }

  async function completeAssessmentOnServer(totals) {
    try {
      const res = await apiPost('/api/career', {
        action: 'complete',
        totals,
        completedAt: new Date().toISOString()
      });
      if (res.entry) {
        history.unshift(res.entry);
        history = history.slice(0, 30);
        renderHistory();
      }
    } catch (err) {
      console.warn('[career] нәтиже сақтау сәтсіз:', err.message);
    }
  }

  async function loadCareerFromServer() {
    try {
      const data = await apiGet('/api/career');
      const career = data.career;
      if (career.assessment && career.assessment.answers) {
        answers = career.assessment.answers.map((v) => Math.min(5, Math.max(0, Number(v) || 0)));
        index = Math.min(QUESTIONS.length - 1, Math.max(0, Number(career.assessment.index) || 0));
      }
      if (Array.isArray(career.history)) {
        history = career.history.slice(0, 30).map((item) => ({
          ...item,
          careerNames: Array.isArray(item.careerNames) ? item.careerNames : getRecommendedCareers(item.totals)
        }));
      }
      renderHistory();
    } catch (err) {
      console.warn('[career] деректер жүктеу сәтсіз:', err.message);
    }
  }

  answersEl.addEventListener('change', (event) => {
    const input = event.target.closest('input[name="careerAnswer"]');
    if (!input || !answersEl.contains(input)) return;
    const value = Number(input.value);
    if (!Number.isInteger(value) || value < 1 || value > 5) return;
    answers[index] = value;
    renderQuestion();
    saveStateToServer();
    answersEl.querySelector(`input[name="careerAnswer"][value="${value}"]`)?.focus();
  });

  document.getElementById('careerStart').addEventListener('click', showAssessment);
  nextBtn.addEventListener('click', () => {
    const selectedInput = answersEl.querySelector('input[name="careerAnswer"]:checked');
    if (selectedInput) {
      answers[index] = Number(selectedInput.value);
    }
    if (!answers[index]) {
      document.getElementById('careerAnswerHint').textContent = 'Алдымен жауап нұсқаларының бірін таңда.';
      answersEl.querySelector('input[name="careerAnswer"]')?.focus();
      return;
    }
    saveStateToServer();
    if (index === QUESTIONS.length - 1) {
      const totals = Object.fromEntries(Object.keys(CATEGORIES).map((key) => [key, 0]));
      QUESTIONS.forEach((question, questionIndex) => { totals[question.category] += answers[questionIndex]; });
      completeAssessmentOnServer(totals);
      showResults(totals, true);
    } else {
      index += 1;
      renderQuestion();
      questionEl.focus({ preventScroll: true });
    }
  });
  backBtn.addEventListener('click', () => { if (index > 0) { index -= 1; renderQuestion(); questionEl.focus({ preventScroll: true }); } });
  document.getElementById('careerRetake').addEventListener('click', () => {
    answers = Array(QUESTIONS.length).fill(0);
    index = 0;
    saveStateToServer();
    showAssessment();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.getElementById('careerBackHistory').addEventListener('click', () => {
    results.classList.add('hidden');
    intro.classList.remove('hidden');
    document.getElementById('careerHistoryPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.getElementById('careerHistoryList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-history-id]');
    if (!button) return;
    const item = history.find((entry) => entry.id === button.dataset.historyId);
    if (item) showResults(item.totals);
  });

  (async function boot() {
    if (!await Shell.init('career')) return;
    await loadCareerFromServer();
    if (answers.every((v) => v > 0)) {
      const totals = Object.fromEntries(Object.keys(CATEGORIES).map((key) => [key, 0]));
      QUESTIONS.forEach((question, questionIndex) => { totals[question.category] += answers[questionIndex]; });
      showResults(totals);
    } else if (answers.some(Boolean)) {
      document.getElementById('careerStart').textContent = 'Сауалнаманы жалғастыру →';
    }
  })();
})();