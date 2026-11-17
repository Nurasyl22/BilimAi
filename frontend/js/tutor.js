'use strict';

/**
 * AI мұғалім беті — жергілікті (офлайн) білім базасымен жауап беретін чат.
 *
 * Жауап табу тәртібі:
 *   1. Сұрақтағы кілт сөздерді білім базасымен салыстыру
 *   2. Ең жоғары ұпай жинаған тақырыптың жауабын қайтару
 *   3. Ештеңе табылмаса — жалпы құрылымды жауап
 *
 * Бұл демо-жауаптар: интернетке шықпайды, серверге де жіберілмейді.
 */

(function () {
  const messagesEl = document.getElementById('chatMessages');
  const form = document.getElementById('chatForm');
  const input = document.getElementById('chatInput');
  const suggestions = document.getElementById('chatSuggestions');

  /* ---------------------------------------------------- білім базасы */
  const KNOWLEDGE = [
    {
      keys: ['фотосинтез', 'photosynthesis', 'өсімдік', 'хлорофилл', 'жапырақ'],
      title: 'Фотосинтез',
      answer: [
        'Фотосинтез — өсімдіктердің жарық энергиясын пайдаланып, су мен көмірқышқыл газынан глюкоза жасайтын процесі.',
        'Қарапайым түрде: жапырақ — кішкентай ас үй. Жарық — от, су мен ауа — шикізат, ал дайын тағам — глюкоза.',
        'Теңдеуі: 6CO₂ + 6H₂O + жарық → C₆H₁₂O₆ + 6O₂',
        'Бұл процесс хлоропласт ішіндегі хлорофиллде жүреді, сондықтан жапырақ жасыл түсті.'
      ]
    },
    {
      keys: ['ньютон', 'newton', 'күш', 'үдеу', 'заң'],
      title: 'Ньютон заңдары',
      answer: [
        'Ньютонның екінші заңы: денеге әсер ететін күш оның массасы мен үдеуінің көбейтіндісіне тең.',
        'Формуласы: F = m · a',
        'Яғни бірдей күшпен үлкен массаны итерсең, ол баяу үдейді; жеңіл дене тез үдейді.',
        'Мысал: 2 кг допты 10 Н күшпен итерсең, үдеуі a = F/m = 10/2 = 5 м/с².'
      ]
    },
    {
      keys: ['бөлшек', 'бөлшектер', 'бөлшекті', 'дробь', 'бөлім', 'алым'],
      title: 'Жай бөлшектер',
      answer: [
        'Жай бөлшек — бүтіннің бір бөлігін көрсететін сан: алымы (үстінде) және бөлімі (астында).',
        'Қосу ережесі: бөлімдері бірдей болса, алымдарын қосасыз, бөлім өзгермейді: 2/7 + 3/7 = 5/7.',
        'Бөлімдері әртүрлі болса, алдымен ортақ бөлімге келтіресіз: 1/2 + 1/3 = 3/6 + 2/6 = 5/6.',
        'Көбейту: алымды алымға, бөлімді бөлімге көбейтесіз: 2/3 · 3/5 = 6/15 = 2/5.'
      ]
    },
    {
      keys: ['квадрат теңдеу', 'дискриминант', 'квадрат', 'теңдеу', 'x2'],
      title: 'Квадрат теңдеу',
      answer: [
        'Квадрат теңдеу — ax² + bx + c = 0 түріндегі теңдеу, мұнда a ≠ 0.',
        'Шешу жолы — дискриминант: D = b² − 4ac.',
        'Егер D > 0 болса, екі түбір бар: x = (−b ± √D) / 2a.',
        'D = 0 болса, бір түбір: x = −b / 2a. D < 0 болса, нақты түбір жоқ.',
        'Мысал: x² − 5x + 6 = 0 → D = 25 − 24 = 1 → x₁ = 3, x₂ = 2.'
      ]
    },
    {
      keys: ['атом', 'молекула', 'химия', 'зат', 'элемент'],
      title: 'Атом және молекула',
      answer: [
        'Атом — заттың ең кішкентай химиялық бөлшегі. Ол ядро мен электрондардан тұрады.',
        'Ядро ішінде протон (оң заряд) және нейтрон (зарядсыз) бар. Электрондар теріс зарядты.',
        'Молекула — екі немесе одан көп атомның байланысуы: H₂O, CO₂, O₂.',
        'Протон саны элементті анықтайды: 1 протон — сутек, 6 протон — көміртек.'
      ]
    },
    {
      keys: ['гравитация', 'тартылыс', 'ауырлық', 'g ', 'еркін түсу'],
      title: 'Ауырлық күші',
      answer: [
        'Ауырлық күші — Жердің денелерді өзіне тартатын күші. Ол әрқашан төменге бағытталған.',
        'Формуласы: F = m · g, мұнда g ≈ 9,8 м/с² (есептерде көбіне 10 деп алынады).',
        'Масса мен салмақ бір нәрсе емес: масса килограммен өлшенеді, салмақ — күш, ньютонмен.',
        'Айдың тартылысы Жерден 6 есе әлсіз, сондықтан астронавт Айда жеңіл сезінеді.'
      ]
    },
    {
      keys: ['ағылшын', 'english', 'тіл', 'сөз', 'грамматика', 'present', 'past'],
      title: 'Ағылшын тілі',
      answer: [
        'Ағылшын тілінде шақтарды үш топқа бөлуге болады: өткен, осы, келер.',
        'Present Simple — әдеттегі әрекет: I study every day.',
        'Past Simple — біткен әрекет: I studied yesterday. Ережелі етістікке -ed қосылады.',
        'Future Simple — келер әрекет: will + етістік: I will study tomorrow.',
        'Есте сақтау кеңесі: әр шаққа бір мысал жаттап ал, оны күнде қайтала.'
      ]
    },
    {
      keys: ['тарих', 'history', 'соғыс', 'хан', 'мемлекет'],
      title: 'Тарихты оқу әдісі',
      answer: [
        'Тарихты жаттамай, себеп-салдар тізбегімен оқыған тиімді: не болды → неге болды → немен аяқталды.',
        'Әр оқиғаға үш сұрақ қой: кім? қашан? неліктен?',
        'Күндерді топтап жатта: онжылдық бойынша топтаса, реті оңай қалады.',
        'Оқиғаны өз сөзіңмен 2-3 сөйлемге жинақтап жаз — бірден есте қалады.'
      ]
    },
    {
      keys: ['есте сақтау', 'жаттау', 'мнемоника', 'ұмыт', 'есімде қалмайды'],
      title: 'Жаттау әдістері',
      answer: [
        'Есте сақтаудың ең тиімді жолы — қайталау аралығын ұзарту: бүгін, ертең, үш күннен кейін.',
        'Ақпаратты өз сөзіңмен айтып көр — бұл пассив оқудан әлдеқайда күшті.',
        'Мнемоника: тақырыптың бас әріптерінен сөз құрап ал.',
        'Ұйқысыз жаттаған нашар қалады: ми ақпаратты ұйқы кезінде бекітеді.'
      ]
    },
    {
      keys: ['математика', 'есеп', 'формула', 'процент', 'пайыз'],
      title: 'Пайыз есептері',
      answer: [
        'Пайыз — жүздік үлес: 1% = 1/100.',
        'Санның пайызын табу: 200-дің 15% = 200 · 15/100 = 30.',
        'Керісінше, пайызды табу: 30 саны 200-дің неше пайызы? → 30/200 · 100 = 15%.',
        'Пайызды арттыру: баға 25% өссе, ол 1,25 есе көбейгені: 400 · 1,25 = 500.'
      ]
    }
  ];

  const GREETINGS = ['сәлем', 'салем', 'привет', 'hello', 'hi', 'ассалаумағалейкум'];

  /* --------------------------------------------------------- көмекші */
  function copy() {
    return {
      greet: I18n.t('hello'),
      thinking: I18n.t('tutor.thinking')
    };
  }

  function bubble(role, text) {
    const wrapper = document.createElement('div');
    wrapper.className = `message ${role}`;

    const avatar = document.createElement('span');
    avatar.className = 'msg-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = role === 'assistant' ? '🤖' : (Shell.user ? Shell.user.initials : 'Мен');

    const body = document.createElement('div');
    body.className = 'msg-bubble';
    text.split('\n').forEach((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      body.appendChild(p);
    });

    wrapper.appendChild(avatar);
    wrapper.appendChild(body);
    messagesEl.appendChild(wrapper);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return wrapper;
  }

  function normalize(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function findAnswer(question) {
    const q = normalize(question);

    if (GREETINGS.some((g) => q === g || q.startsWith(g + ' '))) {
      return `${copy().greet}! Мен BilimAI мұғалімімін. Қай тақырыпты түсіндірейін? Мысалы: фотосинтез, Ньютон заңы, бөлшектер немесе квадрат теңдеу.`;
    }

    let best = null;
    let bestScore = 0;

    for (const topic of KNOWLEDGE) {
      let score = 0;
      for (const key of topic.keys) {
        const k = normalize(key);
        if (!k) continue;
        if (q.includes(k)) score += k.length >= 4 ? 3 : 2;
      }
      if (score > bestScore) {
        bestScore = score;
        best = topic;
      }
    }

    if (best) {
      return `${best.title}\n${best.answer.join('\n')}`;
    }

    // тақырып табылмаса — пайдалы құрылым бер
    return [
      `«${String(question).trim()}» деген сұраққа нақты дайын жауап таба алмадым.`,
      'Бірақ былай талдайық: алдымен анықтамасын, содан кейін формуласын, соңында бір мысалын қарастырайық.',
      'Сұрағыңды сәл нақтылашы: қай сынып, қай пән, қандай бөлігі түсініксіз?',
      'Мына тақырыптар бойынша толық түсіндіре аламын: фотосинтез, Ньютон заңдары, бөлшектер, квадрат теңдеу, атом, ауырлық күші, пайыз есептері, жаттау әдістері.'
    ].join('\n');
  }

  /* ------------------------------------------------------- бастапқы */
  function greet() {
    messagesEl.innerHTML = '';
    bubble(
      'assistant',
      'Сәлем! Мен BilimAI мұғалімімін.\nҚай тақырып түсініксіз болса, сол туралы сұра — қарапайым тілмен, мысалдармен түсіндіремін.'
    );
  }

  /* ------------------------------------------------------ жіберу */
  function send(question) {
    const text = String(question || '').trim();
    if (!text) return;

    bubble('user', text);
    if (input) input.value = '';

    const thinking = bubble('assistant', copy().thinking);
    thinking.classList.add('is-thinking');

    const delay = 380 + Math.min(900, text.length * 12);
    setTimeout(() => {
      const answer = findAnswer(text);
      thinking.remove();
      bubble('assistant', answer);
    }, delay);
  }

  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      send(input ? input.value : '');
    });
  }

  if (suggestions) {
    suggestions.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-question]');
      if (!chip) return;
      send(chip.getAttribute('data-question'));
    });
  }

  /* ---------------------------------------------------------- boot */
  (async function boot() {
    const session = await Shell.init('tutor');
    if (!session) return;

    greet();
    Shell.onRefresh = greet;

    if (input) input.focus();
  })();
})();
