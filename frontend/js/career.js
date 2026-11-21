'use strict';

(function () {
  const STORAGE_KEY = 'bilimai_career_assessment_v1';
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
      ['Психолог-зерттеуші', 'Адамның ойлауын, сезімін және мінез-құлқын зерттейді.', 'Биология · Қоғамтану · Тіл']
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

  function saveState(extra = {}) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ answers, index, ...extra })); } catch { /* жергілікті сақтау қолжетімсіз болса да жұмыс жалғасады */ }
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && Array.isArray(saved.answers) && saved.answers.length === QUESTIONS.length) {
        answers = saved.answers.map((value) => Math.min(5, Math.max(0, Number(value) || 0)));
        index = Math.min(QUESTIONS.length - 1, Math.max(0, Number(saved.index) || 0));
        return saved;
      }
    } catch { /* сақталған дерек оқылмаса, жаңа сауалнама басталады */ }
    return null;
  }

  function showAssessment() {
    intro.classList.add('hidden');
    results.classList.add('hidden');
    assessment.classList.remove('hidden');
    renderQuestion();
    questionEl.focus({ preventScroll: true });
  }

  function renderQuestion() {
    const [categoryKey, text] = QUESTIONS[index];
    const category = CATEGORIES[categoryKey];
    document.getElementById('careerStepLabel').textContent = `${index + 1} / ${QUESTIONS.length} сұрақ`;
    const percent = Math.round(((index + 1) / QUESTIONS.length) * 100);
    document.getElementById('careerPercent').textContent = `${percent}%`;
    document.getElementById('careerProgressBar').style.width = `${percent}%`;
    document.getElementById('careerCategoryLabel').textContent = `${category.icon} ${category.name.toLocaleUpperCase('kk-KZ')}`;
    questionEl.textContent = text;
    answersEl.innerHTML = '';
    answerLabels.forEach((label, answerIndex) => {
      const value = answerIndex + 1;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `career-answer${answers[index] === value ? ' is-selected' : ''}`;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(answers[index] === value));
      button.innerHTML = `<span class="career-answer-number">${value}</span><span>${label}</span>`;
      button.addEventListener('click', () => {
        answers[index] = value;
        saveState();
        renderQuestion();
        answersEl.children[value - 1].focus();
      });
      answersEl.appendChild(button);
    });
    backBtn.disabled = index === 0;
    nextBtn.disabled = !answers[index];
    nextBtn.textContent = index === QUESTIONS.length - 1 ? 'Нәтижені көру →' : 'Келесі →';
    document.getElementById('careerAnswerHint').textContent = answers[index] ? 'Жауабың сақталды.' : 'Жалғастыру үшін бір жауап таңда.';
  }

  function showResults() {
    const totals = Object.fromEntries(Object.keys(CATEGORIES).map((key) => [key, 0]));
    QUESTIONS.forEach(([category], questionIndex) => { totals[category] += answers[questionIndex]; });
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
    saveState({ completed: true, totals });
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  document.getElementById('careerStart').addEventListener('click', showAssessment);
  nextBtn.addEventListener('click', () => {
    if (!answers[index]) return;
    if (index === QUESTIONS.length - 1) showResults();
    else { index += 1; saveState(); renderQuestion(); questionEl.focus({ preventScroll: true }); }
  });
  backBtn.addEventListener('click', () => { if (index > 0) { index -= 1; saveState(); renderQuestion(); questionEl.focus({ preventScroll: true }); } });
  document.getElementById('careerRetake').addEventListener('click', () => {
    answers = Array(QUESTIONS.length).fill(0);
    index = 0;
    saveState();
    showAssessment();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  (async function boot() {
    if (!await Shell.init('career')) return;
    const saved = loadState();
    if (saved && saved.completed && answers.every(Boolean)) showResults();
    else if (answers.some(Boolean)) document.getElementById('careerStart').textContent = 'Сауалнаманы жалғастыру →';
  })();
})();
