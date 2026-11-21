'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const typeButtons = [...document.querySelectorAll('.activity-type-switch button')];
  let type = 'quiz';
  let publicActivity = null;
  let myActivities = [];
  let currentCard = 0;
  let cardFlipped = false;
  let cardMarks = [];
  let selectedAnswers = [];
  let activeDialogActivityId = '';
  let ephemeralDeviceId = '';

  function participantDeviceId() {
    const key = 'bilimai_activity_device_id';
    for (const storageName of ['localStorage', 'sessionStorage']) {
      try {
        const storage = window[storageName];
        let id = storage.getItem(key);
        if (!/^[0-9a-f-]{36}$/i.test(id || '')) {
          id = crypto.randomUUID();
          storage.setItem(key, id);
        }
        return id;
      } catch { /* сақтау жабық болу мүмкін; уақытша ID қолданамыз */ }
    }
    if (!ephemeralDeviceId) ephemeralDeviceId = crypto.randomUUID();
    return ephemeralDeviceId;
  }

  function safe(value) { return UiKit.escapeHtml(value); }
  function status(id, text, kind) {
    const el = $(id);
    el.textContent = text || '';
    el.className = `message-box${kind ? ` is-${kind}` : ''}`;
  }

  function blankItem() {
    const list = $('activityBuilderList');
    const count = list.children.length;
    const maxItems = type === 'cards' ? 40 : 25;
    if (count >= maxItems) return status('activityCreateMessage', `Ең көбі ${maxItems} тапсырма қосылады.`, 'error');
    const row = document.createElement('article');
    row.className = 'activity-item-editor';
    if (type === 'quiz') {
      const group = `correct-${crypto.randomUUID()}`;
      row.innerHTML = `<div class="activity-item-head"><strong>Сұрақ ${count + 1}</strong><button class="activity-remove" type="button" aria-label="Сұрақты өшіру">×</button></div><label class="activity-label">Сұрақ мәтіні<textarea class="input activity-question" maxlength="500" rows="2" required></textarea></label><div class="activity-options">${[1, 2, 3, 4].map((n) => `<label class="activity-option"><input type="radio" name="${group}" value="${n - 1}" ${n === 1 ? 'checked' : ''}><input class="input" maxlength="300" placeholder="Жауап нұсқасы ${n}" required></label>`).join('')}</div><small class="activity-hint">Дұрыс жауаптың жанындағы дөңгелекті белгіле.</small>`;
    } else if (type === 'match') {
      row.innerHTML = `<div class="activity-item-head"><strong>Жұп ${count + 1}</strong><button class="activity-remove" type="button" aria-label="Жұпты өшіру">×</button></div><div class="activity-match-fields"><label class="activity-label">Сәйкестендіретін ұғым<input class="input activity-match-left" maxlength="300" placeholder="Мысалы: Астана" required></label><label class="activity-label">Оның жұбы / сипаттамасы<input class="input activity-match-right" maxlength="300" placeholder="Мысалы: Қазақстанның астанасы" required></label></div>`;
    } else {
      row.innerHTML = `<div class="activity-item-head"><strong>Карточка ${count + 1}</strong><button class="activity-remove" type="button" aria-label="Карточканы өшіру">×</button></div><label class="activity-label">Алдыңғы бет<textarea class="input activity-front" maxlength="500" rows="2" placeholder="Сұрақ немесе ұғым" required></textarea></label><label class="activity-label">Жауабы<textarea class="input activity-back" maxlength="800" rows="2" placeholder="Жауап немесе түсіндірме" required></textarea></label>`;
    }
    row.querySelector('.activity-remove').addEventListener('click', () => {
      if (list.children.length <= 1) return status('activityCreateMessage', 'Кемінде бір тапсырма қалсын.', 'error');
      row.remove();
      renumber();
    });
    list.append(row);
    status('activityCreateMessage', '', '');
  }

  function renumber() {
    [...$('activityBuilderList').children].forEach((item, index) => {
      const strong = item.querySelector('.activity-item-head strong');
      if (strong) strong.textContent = `${type === 'quiz' ? 'Сұрақ' : type === 'match' ? 'Жұп' : 'Карточка'} ${index + 1}`;
    });
  }

  function changeType(next) {
    type = next;
    $('activityAiPanel').hidden = next !== 'quiz';
    typeButtons.forEach((button) => button.classList.toggle('active', button.dataset.type === next));
    $('activityBuilderList').replaceChildren();
    blankItem();
    blankItem();
    $('addActivityItem').textContent = next === 'quiz' ? '＋ Сұрақ қосу' : next === 'match' ? '＋ Жұп қосу' : '＋ Карточка қосу';
    status('activityCreateMessage', '', '');
  }

  function collectItems() {
    return [...$('activityBuilderList').children].map((row) => {
      if (type === 'cards') return { front: row.querySelector('.activity-front').value.trim(), back: row.querySelector('.activity-back').value.trim() };
      if (type === 'match') return { left: row.querySelector('.activity-match-left').value.trim(), right: row.querySelector('.activity-match-right').value.trim() };
      const inputs = [...row.querySelectorAll('.activity-options .input')];
      return {
        question: row.querySelector('.activity-question').value.trim(),
        options: inputs.map((input) => input.value.trim()),
        correct: Number(row.querySelector('.activity-options input[type="radio"]:checked')?.value)
      };
    });
  }

  async function generateAiQuiz() {
    const topic = $('aiQuizTopic').value.trim();
    if (!topic) {
      $('aiQuizTopic').focus();
      return status('activityAiMessage', 'Алдымен тесттің тақырыбын жаз.', 'error');
    }
    const existing = collectItems();
    const hasContent = existing.some((item) => type === 'quiz' ? item.question || item.options.some(Boolean) : false);
    if (hasContent && !window.confirm('Қазіргі сұрақтарды AI жасаған сұрақтармен алмастырайын ба?')) return;

    const button = $('generateAiQuiz');
    button.disabled = true;
    button.innerHTML = '<span class="ai-loading-dot">✦</span> AI сұрақ құрастырып жатыр…';
    status('activityAiMessage', 'Тақырыпқа сай сұрақтар дайындалып жатыр. Бірнеше секунд күте тұр.', '');
    try {
      const data = await API.generateQuiz({
        topic,
        subject: $('aiQuizSubject').value,
        grade: Number($('aiQuizGrade').value),
        count: Number($('aiQuizCount').value),
        lang: I18n.lang
      });
      const questions = Array.isArray(data.questions) ? data.questions : [];
      if (!questions.length) throw new Error('AI жарамды сұрақ қайтармады. Қайталап көр.');
      $('activityBuilderList').replaceChildren();
      questions.forEach((question) => {
        blankItem();
        const row = $('activityBuilderList').lastElementChild;
        row.querySelector('.activity-question').value = question.q || '';
        const options = [...row.querySelectorAll('.activity-options .input')];
        options.forEach((input, index) => { input.value = question.options && question.options[index] || ''; });
        const correctIndex = Math.min(Math.max(Number(question.correct) || 0, 0), options.length - 1);
        const correct = row.querySelector(`.activity-options input[type="radio"][value="${correctIndex}"]`);
        if (correct) correct.checked = true;
      });
      renumber();
      if (!$('activityTitle').value.trim()) $('activityTitle').value = `${$('aiQuizSubject').value} · ${topic}`.slice(0, 100);
      // Толық емес болса да сұрақтар жоғалмайды — автор жетпегенін өзі қосады.
      const requested = Number(data.requested) || Number($('aiQuizCount').value) || questions.length;
      if (questions.length < requested) {
        status('activityAiMessage', `AI ${requested} сұрақтың орнына ${questions.length} сұрақ құрды. Қалғанын өзің қоса аласың.`, '');
      } else {
        status('activityAiMessage', `${questions.length} сұрақ дайын. Дұрыс жауаптарды тексеріп, қажет болса өңде.`, 'ok');
      }
      $('activityBuilderList').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      status('activityAiMessage', err.message || 'AI тест жасай алмады. Қайталап көр.', 'error');
    } finally {
      button.disabled = false;
      button.innerHTML = '<span>✦</span> AI арқылы жасау';
    }
  }

  async function loadOwnerStats(id) {
    try {
      const [{ stats }, { results }] = await Promise.all([API.getActivity(id), API.getActivityResults(id)]);
      const history = results.length ? `<div class="activity-result-list">${results.slice(0, 12).map((result) => `<span><strong>${safe(result.name)}</strong><small>${result.correct}/${result.total} · ${result.percent}% · ${new Date(result.createdAt).toLocaleString()}</small></span>`).join('')}</div>` : '<small>Әзірге ешкім орындаған жоқ.</small>';
      $('activityOwnerStats').innerHTML = `<span><strong>${stats.completions}</strong> адам орындады</span><span>Орташа нәтиже <strong>${stats.average}%</strong></span><button type="button" id="refreshActivityStats">Жаңарту ↻</button>${history}`;
      $('refreshActivityStats').addEventListener('click', () => loadOwnerStats(id));
    } catch { $('activityOwnerStats').textContent = 'Нәтижені жүктеу мүмкін болмады.'; }
  }

  function renderMyActivities(activities) {
    const list = $('myActivitiesList');
    myActivities = activities;
    $('activityLimitCount').textContent = `${activities.length}/5`;
    const limitReached = activities.length >= 5;
    $('publishActivity').disabled = limitReached;
    $('publishActivity').textContent = limitReached ? '5 тапсырма лимиті толды' : 'Сілтеме жасау ↗';
    $('publishActivity').classList.toggle('is-disabled', limitReached);
    if (!activities.length) {
      list.innerHTML = '<div class="my-activities-empty"><span>✦</span><strong>Әзірге тапсырма жасамадың</strong><p>Алғашқы тестіңді немесе карточка жинағыңды құрастыр. Жасағандарың осы тізімде сақталады.</p></div>';
      return;
    }
    list.innerHTML = activities.map((activity) => {
      const url = `/activities?id=${encodeURIComponent(activity.id)}`;
      const typeLabel = activity.type === 'cards' ? 'Карточкалар' : activity.type === 'match' ? 'Сәйкестендіру' : 'Тест';
      const date = new Date(activity.createdAt).toLocaleDateString();
      return `<article class="my-activity-item" data-id="${safe(activity.id)}"><button class="my-activity-main" type="button" data-open-activity="${safe(activity.id)}"><span class="my-activity-icon">${activity.type === 'cards' ? '🗂️' : '✍️'}</span><span><strong>${safe(activity.title)}</strong><small>${typeLabel} · ${activity.itemsCount} тапсырма · ${date}</small></span><span class="my-activity-chevron">Толығырақ →</span></button><div class="my-activity-stats"><span><strong>${activity.completions}</strong> орындады</span><span>орташа <strong>${activity.average}%</strong></span></div><div class="my-activity-actions"><button class="btn" type="button" data-copy="${url}">Сілтемені көшіру</button><button class="btn btn-danger" type="button" data-delete-activity="${safe(activity.id)}">Өшіру</button></div></article>`;
    }).join('');
  }

  async function loadMyActivities() {
    const list = $('myActivitiesList');
    list.innerHTML = '<div class="activity-loading">Тізім жаңартылып жатыр…</div>';
    try {
      const data = await API.myActivities();
      renderMyActivities(data.activities || []);
    } catch (err) {
      list.innerHTML = `<div class="my-activities-empty"><strong>Тапсырмалар жүктелмеді</strong><p>${safe(err.message)}</p><button class="btn" type="button" id="retryMyActivities">Қайта жүктеу</button></div>`;
      $('retryMyActivities')?.addEventListener('click', loadMyActivities);
    }
  }

  async function showActivityDetails(id) {
    const activity = myActivities.find((item) => item.id === id);
    if (!activity) return;
    activeDialogActivityId = id;
    const dialog = $('myActivityDialog');
    const content = $('myActivityDialogContent');
    content.innerHTML = '<div class="activity-loading">Нәтижелер жүктеліп жатыр…</div>';
    dialog.showModal();
    try {
      const [{ results }, { stats }] = await Promise.all([API.getActivityResults(id), API.getActivity(id)]);
      const rows = results.length ? results.map((result) => `<article class="dialog-result-row" data-result-id="${safe(result.id)}"><span class="dialog-result-avatar">${safe(String(result.name).trim().slice(0, 1).toUpperCase())}</span><span class="dialog-result-person"><strong>${safe(result.name)}</strong><small>${new Date(result.createdAt).toLocaleString()}</small></span><span class="dialog-result-score"><strong>${result.percent}%</strong><small>${result.correct}/${result.total} дұрыс</small></span><span class="dialog-result-actions"><button type="button" data-edit-result="${safe(result.id)}">Атын өзгерту</button><button type="button" data-delete-result="${safe(result.id)}">Өшіру</button></span></article>`).join('') : '<div class="my-activities-empty"><span>✦</span><strong>Әзірге ешкім орындаған жоқ</strong><p>Орындау сілтемесін бөліссең, келген нәтижелер осында көрінеді.</p></div>';
      const url = new URL(`/activities?id=${encodeURIComponent(id)}`, location.origin).href;
      content.innerHTML = `<h2 id="myActivityDialogTitle">${safe(activity.title)}</h2><p class="detail-dialog-subtitle">${activity.type === 'cards' ? 'Карточкалар жинағы' : activity.type === 'match' ? 'Сәйкестендіру тапсырмасы' : 'Ортақ тест'} · ${activity.itemsCount} тапсырма</p><div class="dialog-result-summary"><div><strong>${stats.completions}</strong><small>орындаған адам</small></div><div><strong>${stats.average}%</strong><small>орташа нәтиже</small></div><div><strong>${results.length}</strong><small>жіберілген жұмыс</small></div></div><div class="dialog-section-head"><strong>Орындағандар</strong><span>${results.length} нәтиже</span></div><div class="dialog-results-list">${rows}</div><div class="detail-dialog-actions"><button class="btn btn-primary" type="button" data-dialog-copy="${safe(url)}">Сілтемені көшіру</button><a class="btn" href="${safe(`/activities?id=${encodeURIComponent(id)}`)}" target="_blank" rel="noopener">Тапсырманы ашу ↗</a></div>`;
    } catch (err) {
      content.innerHTML = `<div class="my-activities-empty"><strong>Нәтижелерді жүктеу мүмкін болмады</strong><p>${safe(err.message)}</p></div>`;
    }
  }

  async function createActivity(event) {
    event.preventDefault();
    const items = collectItems();
    if (type === 'match' && new Set(items.map((item) => item.right.normalize('NFKC').trim().toLocaleLowerCase('kk'))).size !== items.length) {
      return status('activityCreateMessage', 'Сәйкестендіру жауаптары қайталанбасын.', 'error');
    }
    const button = $('publishActivity');
    button.disabled = true;
    status('activityCreateMessage', 'Сілтеме дайындалып жатыр…', '');
    try {
      const result = await API.createActivity({ title: $('activityTitle').value.trim(), type, items });
      const fullUrl = new URL(result.url, location.origin).href;
      $('shareResultTitle').textContent = $('activityTitle').value.trim();
      $('activityShareUrl').value = fullUrl;
      $('openActivityLink').href = fullUrl;
      $('activityShareResult').hidden = false;
      $('activityShareResult').scrollIntoView({ behavior: 'smooth', block: 'center' });
      await loadOwnerStats(result.id);
      await loadMyActivities();
      status('activityCreateMessage', 'Тапсырма жасалды. Сілтемені бөлісе бер.', 'ok');
    } catch (err) {
      status('activityCreateMessage', err.message || 'Тапсырма жасау мүмкін болмады.', 'error');
    } finally { button.disabled = false; }
  }

  function activityFrame(activity, stats) {
    $('activityIntro').hidden = true;
    $('activityCreate').hidden = true;
    $('publicActivityHead').hidden = false;
    $('activityTake').hidden = false;
    const cardMode = activity.type === 'cards';
    const matchMode = activity.type === 'match';
    const typeLabel = cardMode ? 'КАРТОЧКАЛАР' : matchMode ? 'СӘЙКЕСТЕНДІРУ' : 'ОРТАҚ ТЕСТ';
    const intro = cardMode ? `${activity.items.length} оқу карточкасы · жауапты ашып, өзіңді белгіле.` : matchMode ? `${activity.items.length} жұпты дұрыс ұғыммен сәйкестендір.` : `${activity.items.length} сұрақ · нәтижені соңында көресің.`;
    $('activityTake').innerHTML = `<div class="take-heading"><span class="plan-kicker">${typeLabel} · ТІРКЕЛУСІЗ</span><h1>${safe(activity.title)}</h1><p>${intro}</p><div class="take-meta"><span>${stats.completions} адам орындады</span>${stats.completions ? `<span>Орташа ${stats.average}%</span>` : '<span>Алғашқы болып орында!</span>'}<span>Бір атпен/құрылғыдан бір рет</span><span>Күніне 5 ортақ тапсырмаға дейін · Ташкент уақыты</span></div></div><label class="activity-label take-name">Атың <span class="required-name">(міндетті)</span><input class="input" id="participantName" maxlength="32" placeholder="Есіміңді жаз" autocomplete="nickname" required></label><div id="activityQuestionArea"></div><div class="activity-result" id="activityResult" hidden></div>`;
    if (cardMode) renderCard(); else if (matchMode) renderMatching(); else renderQuestion(0);
  }

  function renderMatching() {
    const options = publicActivity.matchOptions || [];
    $('activityQuestionArea').innerHTML = `<form id="publicMatchForm"><div class="take-question-count">СӘЙКЕСТЕНДІРУ · ${publicActivity.items.length} ЖҰП<div class="take-progress"><i style="width:100%"></i></div></div><div class="match-instructions">Әр ұғымның қасынан өзіне сәйкес жауапты таңда. Бір жауапты бір-ақ рет қолдануға болады.</div><div class="match-list">${publicActivity.items.map((item, index) => `<label class="match-row"><span class="match-left">${safe(item.left)}</span><span class="match-arrow" aria-hidden="true">↔</span><select class="match-select" name="match-${index}" required><option value="">Жауапты сонго…</option>${options.map((option) => `<option value="${safe(option)}">${safe(option)}</option>`).join('')}</select></label>`).join('')}</div><button class="btn btn-primary match-submit" type="submit">Нәтижені көру</button></form>`;
    const selects = [...$('publicMatchForm').querySelectorAll('.match-select')];
    const updateOptions = () => {
      const selected = selects.map((select) => select.value).filter(Boolean);
      selects.forEach((select) => [...select.options].forEach((option) => {
        option.disabled = Boolean(option.value && selected.includes(option.value) && select.value !== option.value);
      }));
    };
    selects.forEach((select) => select.addEventListener('change', updateOptions));
    $('publicMatchForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      await submitResult(selects.map((select) => select.value));
    });
  }

  function renderQuestion(index) {
    const item = publicActivity.items[index];
    if (!item) return;
    $('activityQuestionArea').innerHTML = `<form id="publicQuizForm"><div class="take-question-count">СҰРАҚ ${index + 1} / ${publicActivity.items.length}<div class="take-progress"><i style="width:${Math.round(index / publicActivity.items.length * 100)}%"></i></div></div><fieldset class="take-question"><legend>${safe(item.question)}</legend>${item.options.map((option, optionIndex) => `<label class="take-answer"><input type="radio" name="participant-answer" value="${optionIndex}" ${selectedAnswers[index] === optionIndex ? 'checked' : ''} required><span>${safe(option)}</span></label>`).join('')}</fieldset><div class="take-navigation">${index ? '<button class="btn" type="button" id="previousQuestion">← Артқа</button>' : '<span></span>'}<button class="btn btn-primary" type="submit">${index === publicActivity.items.length - 1 ? 'Нәтижені көру' : 'Келесі →'}</button></div></form>`;
    $('previousQuestion')?.addEventListener('click', () => renderQuestion(index - 1));
    $('publicQuizForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const choice = $('publicQuizForm').querySelector('input:checked');
      if (!choice) return;
      selectedAnswers[index] = Number(choice.value);
      if (index + 1 < publicActivity.items.length) renderQuestion(index + 1);
      else await submitResult(selectedAnswers);
    });
  }

  function renderCard() {
    const item = publicActivity.items[currentCard];
    const answered = cardMarks.length === publicActivity.items.length;
    if (answered) {
      $('activityQuestionArea').innerHTML = `<div class="card-finished"><span>✓</span><strong>Карточкалар аяқталды</strong><p>Білгеніңді және қайталауың керегін өзің белгіледің.</p><button class="btn btn-primary" type="button" id="submitCardMarks">Нәтижені сақтау</button></div>`;
      $('submitCardMarks').addEventListener('click', () => submitResult(cardMarks));
      return;
    }
    $('activityQuestionArea').innerHTML = `<div class="take-question-count">КАРТОЧКА ${currentCard + 1} / ${publicActivity.items.length}<div class="take-progress"><i style="width:${Math.round(currentCard / publicActivity.items.length * 100)}%"></i></div></div><button class="flashcard${cardFlipped ? ' is-flipped' : ''}" type="button" id="flashcard"><span>${cardFlipped ? 'ЖАУАБЫ' : 'СҰРАҚ / ҰҒЫМ'}</span><strong>${safe(cardFlipped ? item.back : item.front)}</strong><small>${cardFlipped ? 'Бағалауыңды таңда' : 'Жауабын көру үшін бас'}</small></button>${cardFlipped ? '<div class="card-mark-actions"><button class="btn" type="button" data-known="false">Қайталау керек</button><button class="btn btn-primary" type="button" data-known="true">Білдім ✓</button></div>' : ''}`;
    $('flashcard').addEventListener('click', () => { cardFlipped = !cardFlipped; renderCard(); });
    document.querySelectorAll('.card-mark-actions button').forEach((button) => button.addEventListener('click', () => {
      cardMarks.push(button.dataset.known === 'true');
      currentCard += 1;
      cardFlipped = false;
      renderCard();
    }));
  }

  async function submitResult(answers) {
    const resultBox = $('activityResult');
    const nameInput = $('participantName');
    if (!nameInput.value.trim()) {
      nameInput.setCustomValidity('Нәтижені жіберу үшін атыңды жаз.');
      nameInput.reportValidity();
      return;
    }
    nameInput.setCustomValidity('');
    try {
      const response = await API.submitActivity(publicActivity.id, { name: nameInput.value.trim(), deviceId: participantDeviceId(), answers });
      $('activityQuestionArea').hidden = true;
      resultBox.hidden = false;
      resultBox.innerHTML = `<span>ТАПСЫРМА АЯҚТАЛДЫ</span><strong>${response.result.percent}%</strong><p>${response.result.correct} / ${response.result.total} дұрыс</p><a class="btn btn-primary" href="/activities">Өзің де тапсырма жаса →</a><p class="take-success-note">Нәтиже авторға жіберілді. Тіркелудің қажеті болған жоқ.</p>`;
    } catch (err) {
      resultBox.hidden = false;
      status('activityResult', err.message || 'Нәтижені жіберу мүмкін болмады.', 'error');
    }
  }

  async function loadPublicActivity(id) {
    document.documentElement.classList.remove('auth-checking');
    document.body.classList.add('activity-public-mode');
    const take = $('activityTake');
    take.hidden = false;
    take.innerHTML = '<div class="activity-loading">Тапсырма жүктеліп жатыр…</div>';
    try {
      const data = await API.getActivity(id);
      publicActivity = data.activity;
      cardMarks = [];
      selectedAnswers = [];
      activityFrame(data.activity, data.stats);
    } catch (err) {
      $('activityIntro').hidden = true;
      $('activityCreate').hidden = true;
      $('publicActivityHead').hidden = false;
      take.innerHTML = `<div class="activity-not-found"><span>🔗</span><h1>Тапсырма табылмады</h1><p>${safe(err.message)}</p><a class="btn btn-primary" href="/activities">Басты бетке қайту</a></div>`;
    }
  }

  typeButtons.forEach((button) => button.addEventListener('click', () => changeType(button.dataset.type)));
  $('addActivityItem').addEventListener('click', blankItem);
  $('generateAiQuiz').addEventListener('click', generateAiQuiz);
  $('activityBuilder').addEventListener('submit', createActivity);
  $('refreshMyActivities').addEventListener('click', loadMyActivities);
  $('myActivitiesList').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-copy]');
    if (button) {
      const fullUrl = new URL(button.dataset.copy, location.origin).href;
      try {
        await navigator.clipboard.writeText(fullUrl);
        button.textContent = 'Көшірілді ✓';
        setTimeout(() => { button.textContent = 'Сілтемені көшіру'; }, 1800);
      } catch { button.textContent = 'Көшіру мүмкін болмады'; }
      return;
    }
    const remove = event.target.closest('[data-delete-activity]');
    if (remove) {
      if (!window.confirm('Осы тапсырманы және оның барлық нәтижесін өшірейін бе?')) return;
      try {
        await API.deleteActivity(remove.dataset.deleteActivity);
        if ($('myActivityDialog').open) $('myActivityDialog').close();
        await loadMyActivities();
      } catch (err) { window.alert(err.message || 'Тапсырманы өшіру мүмкін болмады.'); }
      return;
    }
    const open = event.target.closest('[data-open-activity]');
    if (open) showActivityDetails(open.dataset.openActivity);
  });
  $('myActivityDialog').addEventListener('click', (event) => {
    if (event.target === $('myActivityDialog') || event.target.closest('[data-close-dialog]')) $('myActivityDialog').close();
    const copy = event.target.closest('[data-dialog-copy]');
    if (copy) navigator.clipboard.writeText(copy.dataset.dialogCopy).then(() => { copy.textContent = 'Көшірілді ✓'; }).catch(() => { copy.textContent = 'Көшіру мүмкін болмады'; });
    const edit = event.target.closest('[data-edit-result]');
    if (edit) {
      const result = edit.closest('[data-result-id]');
      const previousName = result.querySelector('.dialog-result-person strong').textContent;
      const name = window.prompt('Орындаушының жаңа аты:', previousName);
      if (name === null) return;
      API.updateActivityResult(activeDialogActivityId, edit.dataset.editResult, name).then(() => showActivityDetails(activeDialogActivityId)).catch((err) => window.alert(err.message || 'Атын өзгерту мүмкін болмады.'));
      return;
    }
    const remove = event.target.closest('[data-delete-result]');
    if (remove) {
      const result = remove.closest('[data-result-id]');
      const name = result.querySelector('.dialog-result-person strong').textContent;
      if (!window.confirm(`${name} орындаушысының нәтижесін өшірейін бе?`)) return;
      API.deleteActivityResult(activeDialogActivityId, remove.dataset.deleteResult).then(async () => {
        await showActivityDetails(activeDialogActivityId);
        await loadMyActivities();
      }).catch((err) => window.alert(err.message || 'Нәтижені өшіру мүмкін болмады.'));
    }
  });
  $('copyActivityLink').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('activityShareUrl').value);
      $('copyActivityLink').textContent = 'Көшірілді ✓';
    } catch {
      $('activityShareUrl').select();
      document.execCommand('copy');
      $('copyActivityLink').textContent = 'Көшірілді ✓';
    }
  });
  $('shareActivity').addEventListener('click', async () => {
    const url = $('activityShareUrl').value;
    if (navigator.share) {
      try { await navigator.share({ title: $('shareResultTitle').textContent, text: 'Осы оқу тапсырмасын орындап көр!', url }); } catch { /* Бөлісу терезесін қолданушы жапты. */ }
    } else {
      await navigator.clipboard.writeText(url).catch(() => {});
      $('shareActivity').textContent = 'Сілтеме көшірілді ✓';
    }
  });

  const id = new URLSearchParams(location.search).get('id');
  if (id) loadPublicActivity(id);
  else {
    changeType('quiz');
    Shell.init('activities').then((session) => { if (session) loadMyActivities(); });
  }
})();
