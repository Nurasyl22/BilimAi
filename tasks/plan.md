# Implementation Plan: Unique Quiz URLs and Per-Game Persistence

## Overview
Each quiz/game session receives a stable unique ID (UUID) stored in the database. The user can open any past quiz via a dedicated URL (`/quiz/<id>`), view its results, and — if still in-progress — resume it. New quizzes get new links automatically; old links never change and data is preserved.

## Architecture Decisions

**ID storage**: Each entry in `progress.quizzes[]` already gets `crypto.randomUUID()` at save time (line ~571 of api.js). We will additionally store the same ID on every in-progress quiz state so that the active session also has a linkable ID from the start.

**URL shape**: `/quiz/<uuid>` reuses the existing `frontend/quiz.html`. The frontend reads the ID from `location.pathname`, calls `GET /api/progress/quiz/<uuid>`, and renders accordingly — whether the quiz is finished or still in progress.

**Server routes needed**:
1. `GET /api/progress/quiz/:id` — already exists; returns completed quiz with answers. Extend it to return a `state` field when the quiz is still in progress (so the frontend knows if it should show "resume" or "review").
2. Add `GET /quiz/:id` server route in `server.js` → serves `frontend/quiz.html` with an extra query param `?id=<uuid>` that the frontend uses to distinguish "open specific quiz" from "start fresh".

Actually, simpler approach: no new server route needed for the HTML page itself — `/quiz` already serves `quiz.html`. Instead, we use `GET /api/progress/quiz/:id` which already works, and add a new `GET /api/quiz/resume/:id` endpoint that returns in-progress state keyed by the same UUID. Or even simpler: extend the existing `GET /api/progress/quiz/:id` response to include a `isInProgress` flag and the full saved state (questions + current answer index) so the frontend can branch between "finished view" and "resume view".

**Chosen approach**: Extend `GET /api/progress/quiz/:id` to always return all info (both completed and in-progress fields if present). On the frontend, detect `?id=<uuid>` in the URL, fetch the record, and enter the appropriate mode (view results OR resume). Also store the quiz ID on the in-progress state object so it's retrievable later.

## Task List

### Phase 1: Backend — Assign IDs to in-progress states & enrich API response

**Task 1: Store quiz ID on in-progress state**
- File: `backend/routes/api.js`
- In `POST /api/quiz/save-state`: generate `id: crypto.randomUUID()` and attach it to `progress.currentQuiz`
- In `GET /api/quiz/current`: also return the `id` alongside other fields

**Acceptance criteria:**
- [ ] In-progress quiz state includes a stable `id` field (UUID v4)
- [ ] `GET /api/quiz/current` returns `{ id, grade, subject, topic, questions, answers, index, score, startedAt }`

---

**Task 2: Enrich GET /api/progress/quiz/:id response**
- File: `backend/routes/api.js` (lines 637–653)
- After returning the completed quiz record, check if there's a matching in-progress state with the same ID; if so, merge an `isInProgress: true` flag and the current answer details
- Return format: `{ ok: true, quiz, isInProgress?: boolean, currentState?: {...} }`

**Acceptance criteria:**
- [ ] Response includes `isInProgress` boolean when quiz has an active session
- [ ] Existing consumers of this endpoint aren't broken (backward compatible)

---

**Task 3: Link gameHistory entries to their quiz ID**
- File: `backend/routes/api.js` (~line 695)
- When saving a gameHistory entry after quiz completion, copy the `entry.id` (the same UUID used in `progress.quizzes`) into the gameHistory record as `quizId`

**Acceptance criteria:**
- [ ] gameHistory entries have a `quizId` field pointing to the quiz result's UUID
- [ ] Old entries without `quizId` are tolerated (migration-safe)

---

### Phase 2: Frontend — Link-aware quiz page

**Task 4: Parse URL ID and load matching quiz**
- File: `frontend/js/quiz.js`
- At startup, read `new URLSearchParams(location.search).get('id')`
- If present, call `GET /api/progress/quiz/<id>` instead of the normal flow
- Branch logic:
  - If `isInProgress === true` → restore `questions`, `answers`, `index`, `score` and render the question card directly (resume mode)
  - If `isInProgress !== true` → render the results/history view for that specific quiz

**Acceptance criteria:**
- [ ] Opening `/quiz?id=<uuid>` loads either the in-progress state or the completed results
- [ ] Resume mode restores exact question index, selected answers, and score
- [ ] Finished mode shows the scoreboard + breakdown just like today

---

**Task 5: Render shareable link in quiz header and results**
- File: `frontend/js/quiz.js`
- When entering a quiz (new or resumed), set `window.quizCurrentId` = the UUID
- Show the direct link in the results card (`#resultSaved` area): add a "Сілтемені көшіру" button that copies `/quiz?id=<id>` to clipboard
- Also add a visible URL line in the results section

**Acceptance criteria:**
- [ ] Results screen shows the unique quiz URL
- [ ] Copy button works and gives visual feedback

---

**Task 6: Update game-history.js to link back to quiz detail**
- File: `frontend/js/game-history.js`
- For each gameHistory row, add a "Көру" button that opens `/quiz?id=<quizId>`
- Only show this button when `entry.quizId` is present

**Acceptance criteria:**
- [ ] History entries with a `quizId` show a clickable link to their quiz page
- [ ] Entries without `quizId` (legacy) don't break

---

### Phase 3: Integration & Polish

**Task 7: Auto-copy link on quiz completion**
- File: `frontend/js/quiz.js` (~line 330)
- After `API.saveQuiz()` resolves, extract the returned `entry.id` and assign it to `window.quizCurrentId`
- Use this ID for the shareable link shown in Task 5

**Acceptance criteria:**
- [ ] Every completed quiz gets a permanent link attached to its result display

---

**Task 8: i18n additions**
- File: `frontend/js/i18n.js`
- Add translations:
  - `quiz.url.copy` — "Сілтемені көшіру" / "Copy link" / "Скопировать ссылку"
  - `quiz.url.copied` — "Көшірілді!" / "Copied!" / "Скопировано!"
  - `quiz.resume` — "Жалғастыру" / "Resume" / "Продолжить"
  - `dashboard.row.quizLink` — "Тест сілтемесі" / "Quiz link"

**Acceptance criteria:**
- [ ] All three languages (kk, ru, en) have the new keys
- [ ] UI switches correctly when language changes

---

**Task 9: Dashboard gameHistory rows show direct link**
- File: `frontend/js/dashboard.js` → `renderGames()` function
- Add a small link icon next to each game entry; clicking navigates to `/quiz?id=<gameId>` (or `/quiz?id=<quizId>` if different)
- If no quizId, skip the link

**Acceptance criteria:**
- [ ] Game history rows on dashboard have clickable link icons
- [ ] Clicking navigates to the correct quiz page

---

## Verification Checkpoints

**After Task 2 (backend ready):**
- [ ] `node --check backend/routes/api.js` passes
- [ ] Existing API tests still pass

**After Task 4 (frontend routing):**
- [ ] Open `/quiz` normally → works as before
- [ ] Open `/quiz?id=<valid-uuid-of-completed-quiz>` → shows results
- [ ] Open `/quiz?id=<valid-uuid-of-in-progress-quiz>` → resumes from correct question

**After all tasks complete:**
- [ ] Fresh quiz → completion shows unique URL
- [ ] Copy URL → paste → open in new tab → quiz loads correctly (with auth cookie)
- [ ] Game history page links work
- [ ] Dashboard recent games links work
- [ ] No regressions in login, profile, notes, activities pages

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| `GET /api/progress/quiz/:id` response schema change breaks existing consumer | Low | Keep original `quiz` field intact; only add optional flags |
| In-progress quiz ID not persisted across server restarts | Medium | UUID is already stored in JSONB; survives restarts naturally |
| Sharing URL to another user exposes their data | Medium | Server already checks `userId` matches session — URL alone isn't enough without cookie |
| Old gameHistory entries lack `quizId` | Low | Check `if (entry.quizId)` before linking; graceful fallback |
