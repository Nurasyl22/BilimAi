'use strict';

/**
 * Ақылды конспект беті — конспекті нақты AI моделі құрады.
 *
 * Тақырып → POST /api/ai/notes → модель JSON қайтарады
 * (терминдер, қысқаша мазмұн, есте сақтау кеңесі) → әдемі көрініс.
 *
 * Жергілікті тақырып базасы мен дайын үлгілер ЖОҚ.
 */

(function () {
  const form = document.getElementById('notesForm');
  const topicInput = document.getElementById('notesTopic');
  const subjectSelect = document.getElementById('notesSubject');
  const levelSelect = document.getElementById('notesLevel');
  const output = document.getElementById('notesOutput');
  const quizLink = document.getElementById('notesQuizLink');
  const content = document.getElementById('notesContent');
  const makeBtn = document.getElementById('makeNotes');

  let currentNote = null;
  let currentTopic = '';

  function setText(node, text) {
    if (node) node.textContent = text;
  }

  function showEmpty(message) {
    output.classList.remove('hidden');
    content.innerHTML = `<p class="note-value">${UiKit.escapeHtml(message)}</p>`;
  }

  function render(topic, note, level) {
    const subjectKey = subjectSelect ? subjectSelect.value : 'auto';
    const subjectLabel = I18n.t(`notes.subject.${subjectKey}`) !== `notes.subject.${subjectKey}`
      ? I18n.t(`notes.subject.${subjectKey}`)
      : I18n.t('notes.subject.general');

    let terms = note.terms || [];
    if (level === 'short') terms = terms.slice(0, 2);
    let summaryText = note.summary || '';
    if (level === 'short' && summaryText) {
      summaryText = summaryText.split('. ').slice(0, 1).join('. ');
    }

    content.innerHTML = `
      <div class="notes-topic-title">${UiKit.escapeHtml(topic)}</div>

      <div class="note-block">
        <h3 data-i18n="notes.section.subject">${I18n.t('notes.section.subject')}</h3>
        <div class="note-rows">
          <div class="note-row">
            <span class="note-label" data-i18n="notes.subject.label">${I18n.t('notes.subject.label')}</span>
            <span class="note-value">${UiKit.escapeHtml(subjectLabel)}</span>
          </div>
        </div>
      </div>

      <div class="note-block">
        <h3 data-i18n="notes.section.terms">${I18n.t('notes.section.terms')}</h3>
        <div class="note-rows">
          ${terms.length
            ? terms
                .map(
                  ([term, meaning]) => `
            <div class="note-row">
              <span class="note-label">${UiKit.escapeHtml(term)}</span>
              <span class="note-value">${UiKit.escapeHtml(meaning)}</span>
            </div>`
                )
                .join('')
            : `<p class="note-value">—</p>`}
        </div>
      </div>

      <div class="note-block">
        <h3 data-i18n="notes.section.summary">${I18n.t('notes.section.summary')}</h3>
        <p class="note-value">${UiKit.escapeHtml(summaryText || '—')}</p>
      </div>

      <div class="note-block">
        <h3 data-i18n="notes.section.memory">${I18n.t('notes.section.memory')}</h3>
        <p class="note-value">${UiKit.escapeHtml(note.memory || '—')}</p>
      </div>
    `;

    output.classList.remove('hidden');
  }

  function setBusy(busy) {
    if (makeBtn) makeBtn.disabled = busy;
    const label = makeBtn ? makeBtn.querySelector('span') : null;
    if (label) label.textContent = busy ? I18n.t('notes.generating') : I18n.t('notes.make');
  }

  async function generate() {
    const topic = String(topicInput ? topicInput.value : '').trim();
    if (!topic) {
      if (topicInput) topicInput.focus();
      return;
    }

    const level = levelSelect ? levelSelect.value : 'school';
    const subject = subjectSelect ? subjectSelect.value : 'auto';

    setBusy(true);
    output.classList.remove('hidden');
    content.innerHTML = `<p class="note-value">${I18n.t('tutor.thinking')}</p>`;

    try {
      const data = await API.generateNotes({ topic, subject, level, lang: I18n.lang });
      currentNote = data.note;
      currentTopic = topic;
      render(topic, currentNote, level);
      if (quizLink) {
        const subject = subjectSelect ? subjectSelect.value : 'auto';
        quizLink.href = `quiz.html?topic=${encodeURIComponent(topic)}&subject=${encodeURIComponent(subject)}`;
        quizLink.classList.remove('hidden');
      }

      // сервердегі «конспект жасалды» санағышын өсіреміз (үнсіз) —
      // профилдегі статистика бұрынғыдай жұмыс істеуі үшін
      try {
        const res = await API.noteCreated();
        if (res && res.progress) Shell.progress = res.progress;
      } catch {
        /* санағыш маңызды емес */
      }
    } catch (err) {
      currentNote = null;
      if (quizLink) quizLink.classList.add('hidden');
      showEmpty(`⚠ ${err.message || I18n.t('tutor.error')}`);
    } finally {
      setBusy(false);
    }
  }

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      await generate();
    });
  }

  /* ---------------------------------------------------------- boot */
  (async function boot() {
    const session = await Shell.init('notes');
    if (!session) return;

    // тіл ауысқанда дайын конспекті қайта саламыз (жаңа сұраныс жіберілмейді)
    Shell.onRefresh = () => {
      if (!currentNote || output.classList.contains('hidden')) return;
      render(currentTopic, currentNote, levelSelect ? levelSelect.value : 'school');
    };

    if (topicInput) topicInput.focus();
  })();
})();
