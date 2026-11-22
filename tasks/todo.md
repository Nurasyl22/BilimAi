# Task List: Unique Quiz URLs and Per-Game Persistence

## Phase 1: Backend

- [ ] **Task 1**: Store quiz ID on in-progress state (`POST /api/quiz/save-state`)
  - Generate UUID, attach to `progress.currentQuiz`
  - Return ID in `GET /api/quiz/current`
  - Files: `backend/routes/api.js`

- [ ] **Task 2**: Enrich `GET /api/progress/quiz/:id` response with `isInProgress` flag
  - Merge in-progress state data if quiz is not yet finished
  - Files: `backend/routes/api.js`

- [ ] **Task 3**: Link gameHistory entries to quiz ID
  - Save `entry.id` (from quizzes array) as `quizId` in gameHistory records
  - Files: `backend/routes/api.js`

**Checkpoint Backend:** `node --check` passes, no regressions in existing endpoints

---

## Phase 2: Frontend

- [ ] **Task 4**: Parse `?id=` URL param and load matching quiz
  - Read from `location.search` at startup
  - Call `/api/progress/quiz/<id>`
  - Branch: resume in-progress vs show completed results
  - Files: `frontend/js/quiz.js`

- [ ] **Task 5**: Render shareable link in quiz results
  - Display `/quiz?id=<uuid>` on results card
  - Add "Copy link" button with feedback
  - Files: `frontend/js/quiz.js`

- [ ] **Task 6**: Update game-history.js to link back
  - Add "View" button for entries with `quizId`
  - Navigate to `/quiz?id=<quizId>`
  - Files: `frontend/js/game-history.js`

**Checkpoint Frontend:** `node --check frontend/js/*.js` passes

---

## Phase 3: Integration & Polish

- [ ] **Task 7**: Auto-set `window.quizCurrentId` on quiz completion
  - Capture `entry.id` from saveQuiz response
  - Use for link rendering
  - Files: `frontend/js/quiz.js`

- [ ] **Task 8**: Add i18n translations (kk/ru/en)
  - `quiz.url.copy`, `quiz.url.copied`, `quiz.resume`, `dashboard.row.quizLink`
  - Files: `frontend/js/i18n.js`

- [ ] **Task 9**: Dashboard gameHistory rows show direct link
  - Add link icon next to each game
  - Navigate to `/quiz?id=<id>`
  - Files: `frontend/js/dashboard.js`

**Checkpoint Complete:** Full end-to-end flow verified

---

## Manual Verification Checklist

- [ ] Start server, log in
- [ ] Take a quiz → see unique URL on results screen
- [ ] Copy URL, open in new tab → quiz loads with full results
- [ ] Start a quiz, navigate away, come back via `/quiz?id=<id>` → resumes at correct question
- [ ] Open game-history page → entries with quizId have working links
- [ ] Open dashboard → recent games have working links
- [ ] Switch language (kk/ru/en) → all new strings translate correctly
- [ ] Old URLs (without ?id) still work as before
- [ ] Run: `node --check backend/routes/api.js && node --check frontend/js/quiz.js && node --check frontend/js/dashboard.js && node --check frontend/js/game-history.js && node --check frontend/js/i18n.js`
