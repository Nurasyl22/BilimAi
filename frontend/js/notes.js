'use strict';

/**
 * Ақылды конспект беті — тақырыпты құрылымды конспектке айналдырады.
 *
 * Конспект үш бөлімнен тұрады:
 *  1. Негізгі ұғымдар (тақырыпқа қатысты терминдер)
 *  2. Қысқаша мазмұн (қарапайым тілмен)
 *  3. Есте сақтауға кеңес
 *
 * Деректер жергілікті; серверге тек "конспект жасалды" санағышы жіберіледі.
 */

(function () {
  const form = document.getElementById('notesForm');
  const topicInput = document.getElementById('notesTopic');
  const subjectSelect = document.getElementById('notesSubject');
  const levelSelect = document.getElementById('notesLevel');
  const output = document.getElementById('notesOutput');
  const content = document.getElementById('notesContent');

  /* ---------------------------------------------------- білім базасы */
  const TOPICS = [
    {
      match: ['фотосинтез', 'photosynthesis', 'өсімдік', 'жапырақ'],
      subject: 'biology',
      terms: [
        ['Хлорофилл', 'Жапырақтағы жасыл пигмент, жарықты ұстайды'],
        ['Хлоропласт', 'Фотосинтез жүретін жасуша ішіндегі құрылым'],
        ['Глюкоза', 'Процестің нәтижесінде түзілетін қант'],
        ['Стомата', 'Жапырақтағы газ алмасатын кішкентай тесік']
      ],
      summary:
        'Фотосинтез — өсімдіктердің жарық энергиясын пайдаланып, су мен көмірқышқыл газынан глюкоза жасауы. Процесс хлоропластта жүреді, оттегі бөлінеді. Теңдеуі: 6CO₂ + 6H₂O + жарық → C₆H₁₂O₆ + 6O₂.',
      memory:
        '«Жарық + су + ауа = тағам + оттегі» деп қысқаша жатта. Жапырақты кішкентай ас үй деп елестет.'
    },
    {
      match: ['ньютон', 'newton', 'күш', 'үдеу'],
      subject: 'physics',
      terms: [
        ['Күш (F)', 'Дененің қозғалысын өзгертетін әсер, ньютонмен өлшенеді'],
        ['Масса (m)', 'Дененің инерттілігін сипаттайтын шама, килограммен'],
        ['Үдеу (a)', 'Жылдамдықтың өзгеру жылдамдығы, м/с²'],
        ['Инерция', 'Күш әсер етпесе, қозғалыс сақталады']
      ],
      summary:
        'Ньютонның екінші заңы: F = m · a. Денеге әсер ететін күш оның массасы мен үдеуінің көбейтіндісіне тең. Масса үлкейсе, сол күшпен үдеу азаяды.',
      memory:
        'F = m · a формуласын «Күш = Масса × Үдеу» деп үш сөзге байлап жатта. Бір есеп шығарып көр — формула өзі орнына түседі.'
    },
    {
      match: ['бөлшек', 'дробь', 'алым', 'бөлім'],
      subject: 'math',
      terms: [
        ['Алым', 'Бөлшектің үстіңгі бөлігі — қанша үлес алынғанын көрсетеді'],
        ['Бөлім', 'Бөлшектің астыңғы бөлігі — бүтін нешеге бөлінгенін көрсетеді'],
        ['Ортақ бөлім', 'Әртүрлі бөлімдерді қосу үшін керек болатын бірдей бөлім'],
        ['Қысқарту', 'Алым мен бөлімді бір санға бөлу']
      ],
      summary:
        'Жай бөлшек бүтіннің бір бөлігін көрсетеді. Бөлімдері бірдей болса, қосқанда алымдар қосылып, бөлім өзгермейді. Әртүрлі болса, алдымен ортақ бөлімге келтіреміз.',
      memory:
        '«Бөлім — бөлдің, алым — алдың» деп байланыстыр. 1/2 + 1/3 мысалын бір рет қолмен шығар.'
    },
    {
      match: ['квадрат теңдеу', 'дискриминант', 'теңдеу'],
      subject: 'math',
      terms: [
        ['Дискриминант (D)', 'D = b² − 4ac, түбірлер санын анықтайды'],
        ['Түбір', 'Теңдеуді дұрыс ететін x мәні'],
        ['a, b, c', 'Теңдеудің коэффициенттері'],
        ['Виет теоремасы', 'x₁ + x₂ = −b/a, x₁ · x₂ = c/a']
      ],
      summary:
        'Квадрат теңдеу ax² + bx + c = 0 түрінде жазылады. Дискриминант арқылы шешіледі: D > 0 — екі түбір, D = 0 — бір түбір, D < 0 — нақты түбір жоқ. Түбірлер: x = (−b ± √D) / 2a.',
      memory:
        'Дискриминант формуласын «b квадрат минус төрт a c» деп ырғақпен айт. Бір нақты теңдеуді шығарып, D тап.'
    },
    {
      match: ['атом', 'молекула', 'химия', 'элемент'],
      subject: 'chemistry',
      terms: [
        ['Атом', 'Заттың ең кішкентай химиялық бөлшегі'],
        ['Протон', 'Ядродағы оң зарядты бөлшек'],
        ['Нейтрон', 'Ядродағы зарядсыз бөлшек'],
        ['Электрон', 'Ядро айналасындағы теріс зарядты бөлшек']
      ],
      summary:
        'Атом ядро мен электрондардан тұрады. Ядрода протон мен нейтрон бар. Протон саны элементті анықтайды. Молекула — атомдардың байланысы (H₂O, CO₂).',
      memory:
        'Периодтық кестенің алғашқы 10 элементін ретімен жатта — протон саны реттік нөмірге тең екенін есте сақта.'
    },
    {
      match: ['тарих', 'history', 'соғыс', 'хан'],
      subject: 'history',
      terms: [
        ['Хронология', 'Оқиғалардың уақыт бойынша реті'],
        ['Себеп-салдар', 'Оқиғаның неге болғаны және немен аяқталғаны'],
        ['Дереккөз', 'Тарихи ақпарат алынатын құжат немесе артефакт'],
        ['Дәуір', 'Тарихтың белгілі бір кезеңі']
      ],
      summary:
        'Тарихты оқығанда оқиғаны үш сұрақпен талда: кім, қашан, неліктен. Себеп-салдар тізбегін құру жаттауды жеңілдетеді.',
      memory:
        'Оқиғаларды жылдар бойынша емес, онжылдықтар бойынша топтап жатта. Әр оқиғаны 2 сөйлемге жинақтап жаз.'
    },
    {
      match: ['пайыз', 'процент', 'математика'],
      subject: 'math',
      terms: [
        ['Пайыз', 'Жүздік үлес, 1% = 1/100'],
        ['Үлес', 'Бүтіннің бір бөлігі'],
        ['Өсім', 'Шаманың артуы'],
        ['Кему', 'Шаманың азаюы']
      ],
      summary:
        'Пайыз — санның жүзден бір бөлігі. Санның пайызын табу үшін санды пайызға көбейтіп, 100-ге бөлеміз. Керісінше, пайызды табу үшін бөлікті бүтінге бөліп, 100-ге көбейтеміз.',
      memory:
        '«Пайыз — жүздің үлесі» деп байланыстыр. 200-дің 15%-ын бір рет қолмен есептеп көр.'
    },
    {
      match: ['ағылшын', 'english', 'тіл', 'грамматика'],
      subject: 'language',
      terms: [
        ['Present Simple', 'Әдеттегі, қайталанатын әрекет'],
        ['Past Simple', 'Өткен уақыттағы біткен әрекет'],
        ['Future Simple', 'will + етістік, келер шақ'],
        ['Артикль', 'a / an / the — заттың анықтығын білдіреді']
      ],
      summary:
        'Ағылшын шақтары үш топқа бөлінеді: өткен, осы, келер. Әр шақтың өз көмекші етістігі мен формасы бар. Тұрақты сөз тіркестерін контекспен жаттау тиімді.',
      memory:
        'Әр шаққа бір мысал сөйлем жаттап ал да, оны күнде дауыстап қайтала.'
    }
  ];

  const SUBJECT_LABEL = {
    math: 'notes.subject.math',
    physics: 'notes.subject.physics',
    chemistry: 'notes.subject.chemistry',
    biology: 'notes.subject.biology',
    history: 'notes.subject.history',
    language: 'notes.subject.language',
    auto: 'notes.subject.general'
  };

  /* --------------------------------------------------------- көмекші */
  function normalize(text) {
    return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function detectTopic(topic) {
    const q = normalize(topic);
    let best = null;
    let bestScore = 0;
    for (const item of TOPICS) {
      let score = 0;
      for (const key of item.match) {
        if (q.includes(normalize(key))) score += normalize(key).length;
      }
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  function pickSubject(topic, chosen, detected) {
    if (chosen && chosen !== 'auto') return chosen;
    if (detected) return detected.subject;
    return 'auto';
  }

  function buildFallback(topic) {
    return {
      terms: [
        ['Анықтама', `«${topic}» ұғымының нақты мағынасын оқулықтан бір сөйлеммен жаз`],
        ['Негізгі белгілері', 'Тақырыптың 3-4 маңызды сипатын бөліп көрсет'],
        ['Мысал', 'Күнделікті өмірден немесе есептен бір мысал келтір'],
        ['Байланысы', 'Бұрын өткен қандай тақырыппен байланысты екенін анықта']
      ],
      summary: `«${topic}» тақырыбы бойынша конспект құру үшін алдымен анықтаманы, содан кейін негізгі белгілерді, соңында бір мысалды жазып шық. Осы рет сақталса, тақырып құрылымды болып есте қалады.`,
      memory:
        'Тақырыпты өз сөзіңмен 3 сөйлемге жинақтап айтып көр. Айта алмасаң — конспектің толық емес, қайта оқы.'
    };
  }

  function render(topic, note, level) {
    const subjectKey = pickSubject(topic, subjectSelect ? subjectSelect.value : 'auto', note.detected);
    const rows = [
      [I18n.t('notes.section.subject'), I18n.t(SUBJECT_LABEL[subjectKey] || SUBJECT_LABEL.auto)]
    ];
    const terms = level === 'short' ? note.data.terms.slice(0, 2) : note.data.terms;

    const summaryText =
      level === 'short'
        ? String(note.data.summary).split('. ').slice(0, 1).join('. ')
        : note.data.summary;

    content.innerHTML = `
      <div class="notes-topic-title">${UiKit.escapeHtml(topic)}</div>

      <div class="note-block">
        <h3 data-i18n="notes.section.subject">${I18n.t('notes.section.subject')}</h3>
        <div class="note-rows">
          ${rows
            .map(
              ([label, value]) => `
            <div class="note-row">
              <span class="note-label">${UiKit.escapeHtml(label)}</span>
              <span class="note-value">${UiKit.escapeHtml(value)}</span>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="note-block">
        <h3 data-i18n="notes.section.terms">${I18n.t('notes.section.terms')}</h3>
        <div class="note-rows">
          ${terms
            .map(
              ([term, meaning]) => `
            <div class="note-row">
              <span class="note-label">${UiKit.escapeHtml(term)}</span>
              <span class="note-value">${UiKit.escapeHtml(meaning)}</span>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="note-block">
        <h3 data-i18n="notes.section.summary">${I18n.t('notes.section.summary')}</h3>
        <p class="note-value">${UiKit.escapeHtml(summaryText)}</p>
      </div>

      <div class="note-block">
        <h3 data-i18n="notes.section.memory">${I18n.t('notes.section.memory')}</h3>
        <p class="note-value">${UiKit.escapeHtml(note.data.memory)}</p>
      </div>
    `;

    output.classList.remove('hidden');
  }

  /* ------------------------------------------------------ жіберу */
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const topic = String(topicInput ? topicInput.value : '').trim();
      if (!topic) {
        if (topicInput) topicInput.focus();
        return;
      }

      const level = levelSelect ? levelSelect.value : 'school';
      const detected = detectTopic(topic);
      const data = detected || buildFallback(topic);

      render(topic, { data, detected }, level);

      // серверге санағышты жібереміз (үнсіз)
      try {
        const res = await API.noteCreated();
        if (res && res.progress) Shell.progress = res.progress;
      } catch {
        /* санағыш маңызды емес */
      }
    });
  }

  /* ---------------------------------------------------------- boot */
  (async function boot() {
    const session = await Shell.init('notes');
    if (!session) return;

    // тіл ауысқанда ашық конспект бар болса, қайта саламыз
    Shell.onRefresh = () => {
      if (output.classList.contains('hidden')) return;
      const topic = String(topicInput ? topicInput.value : '').trim();
      if (!topic) return;
      const level = levelSelect ? levelSelect.value : 'school';
      const detected = detectTopic(topic);
      const data = detected || buildFallback(topic);
      render(topic, { data, detected }, level);
    };

    if (topicInput) topicInput.focus();
  })();
})();
