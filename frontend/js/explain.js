'use strict';
(function () {
  const params = new URLSearchParams(location.search);
  const grade = params.get('grade') || '9';
  const subject = params.get('subject') || 'Жалпы пән';
  const topic = params.get('topic') || '';
  const title = document.getElementById('explainTitle');
  const meta = document.getElementById('explainMeta');
  const loading = document.getElementById('explainLoading');
  const content = document.getElementById('explainContent');
  const error = document.getElementById('explainError');
  const summary = document.getElementById('explainSummary');
  const terms = document.getElementById('explainTerms');
  const memory = document.getElementById('explainMemory');
  const quiz = document.getElementById('explainQuiz');
  if (title) title.textContent = topic || 'Тақырыпты түсіндіру';
  if (meta) meta.textContent = `${grade}-сынып · ${subject}`;
  if (quiz) quiz.href = `/quiz?grade=${encodeURIComponent(grade)}&subject=${encodeURIComponent(subject)}&topic=${encodeURIComponent(topic)}`;
  function showError(message) { if (loading) loading.classList.add('hidden'); if (error) { error.textContent = message; error.classList.remove('hidden'); } }
  async function load() {
    if (!topic) return showError('Түсіндіретін тақырып таңдалмаған. Тақырыптар бетіне қайтыңыз.');
    try {
      const data = await API.generateNotes({ topic, subject, level: 'school', lang: 'kk' });
      const note = data.note || data;
      if (summary) summary.textContent = note.summary || 'Бұл тақырыптың негізгі идеясын қарастырамыз.';
      if (terms) terms.innerHTML = (Array.isArray(note.terms) ? note.terms : []).map((item) => {
        const term = Array.isArray(item) ? item[0] : item.term;
        const meaning = Array.isArray(item) ? item[1] : item.meaning;
        return `<article><strong>${UiKit.escapeHtml(term || '')}</strong><p>${UiKit.escapeHtml(meaning || '')}</p></article>`;
      }).join('') || '<p>Негізгі ұғымдар дайындалмады.</p>';
      if (memory) memory.textContent = note.memory || 'Тақырыпты бір мысалмен қайталап көр.';
      if (loading) loading.classList.add('hidden');
      if (content) content.classList.remove('hidden');
    } catch (err) { showError(err.message || 'Түсіндірме жүктелмеді. Қайталап көріңіз.'); }
  }
  load();
}());
