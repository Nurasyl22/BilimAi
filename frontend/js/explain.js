'use strict';
(function () {
  const gradesEl = document.getElementById('explainGrades');
  const subjectsEl = document.getElementById('explainSubjects');
  const topicsEl = document.getElementById('explainTopics');
  const topicsWrap = document.getElementById('explainTopicsWrap');
  const topicsTitle = document.getElementById('explainTopicsTitle');
  const selector = document.querySelector('.explain-selector');
  const card = document.getElementById('explainCard');
  let grade = null; let subject = '';
  function chooseGrade(value) {
    grade = value; subject = '';
    gradesEl.querySelectorAll('.quiz-grade').forEach((item) => item.classList.toggle('is-selected', Number(item.dataset.grade) === value));
    subjectsEl.innerHTML = ''; topicsWrap.classList.add('hidden');
    (window.GRADE_TOPICS[value] || []).forEach((item) => { const button = document.createElement('button'); button.className = 'quiz-subject'; button.type = 'button'; button.innerHTML = `<strong>${UiKit.escapeHtml(item.name)}</strong><small>${item.topics.length} тақырып</small>`; button.addEventListener('click', () => chooseSubject(item, button)); subjectsEl.appendChild(button); });
  }
  function chooseSubject(item, button) {
    subject = item.name; subjectsEl.querySelectorAll('.quiz-subject').forEach((el) => el.classList.toggle('is-selected', el === button)); topicsWrap.classList.remove('hidden'); topicsTitle.textContent = `${subject} · ${grade}-сынып тақырыптары`; topicsEl.innerHTML = '';
    item.topics.forEach((topic) => { const link = document.createElement('button'); link.type = 'button'; link.className = 'quiz-topic-option'; link.textContent = topic; link.addEventListener('click', () => loadExplanation(topic)); topicsEl.appendChild(link); });
  }
  async function loadExplanation(topic) {
    selector.classList.add('hidden'); card.classList.remove('hidden');
    document.getElementById('explainTitle').textContent = topic; document.getElementById('explainMeta').textContent = `${grade}-сынып · ${subject}`;
    document.getElementById('explainLoading').classList.remove('hidden'); document.getElementById('explainContent').classList.add('hidden'); document.getElementById('explainError').classList.add('hidden');
    document.getElementById('explainQuiz').href = `/quiz?grade=${grade}&subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(topic)}`;
    try { const data = await API.generateNotes({ topic, subject, level: 'school', lang: 'kk' }); const note = data.note || data; document.getElementById('explainSummary').textContent = note.summary || 'Бұл тақырыптың негізгі идеясын қарастырамыз.'; document.getElementById('explainTerms').innerHTML = (note.terms || []).map((item) => { const term = Array.isArray(item) ? item[0] : item.term; const meaning = Array.isArray(item) ? item[1] : item.meaning; return `<article><strong>${UiKit.escapeHtml(term || '')}</strong><p>${UiKit.escapeHtml(meaning || '')}</p></article>`; }).join(''); document.getElementById('explainMemory').textContent = note.memory || 'Тақырыпты мысалмен қайталап көр.'; document.getElementById('explainLoading').classList.add('hidden'); document.getElementById('explainContent').classList.remove('hidden'); } catch (err) { document.getElementById('explainLoading').classList.add('hidden'); const error = document.getElementById('explainError'); error.textContent = err.message || 'Түсіндірме жүктелмеді.'; error.classList.remove('hidden'); }
  }
  document.getElementById('explainBack').addEventListener('click', () => { card.classList.add('hidden'); selector.classList.remove('hidden'); });
  async function init() {
    const session = await Shell.init('explain');
    if (!session) return;
    Object.keys(window.GRADE_TOPICS || {}).map(Number).sort((a, b) => a - b).forEach((value) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'quiz-grade'; button.dataset.grade = value; button.textContent = `${value}-сынып`; button.addEventListener('click', () => chooseGrade(value)); gradesEl.appendChild(button); });
  }
  init();
}());
