# BilimAI

Ақылды оқу көмекшісі — бір Node серверінде frontend + backend,
деректері PostgreSQL (Neon) дерекқорында.

## Құрылым

```
BilimAI/
├─ backend/            # Node сервері (тәуелділігі: тек pg)
│  ├─ server.js        # HTTP сервер: беттер, күзет, health
│  ├─ routes/api.js    # /api/* маршруттары
│  ├─ routes/ai.js     # /api/ai/* — чат (SSE), конспект, тест
│  ├─ lib/store.js     # PostgreSQL қоймасы (app_state, JSONB)
│  ├─ lib/auth.js      # scrypt-хэш, сессиялар, cookie
│  ├─ lib/ai-provider.js    # OpenAI-үйлесімді провайдермен байланыс
│  ├─ lib/ai-settings.js    # AI баптаулары (тек env-ден оқылады)
│  └─ lib/utils.js     # JSON көмекшілері, валидация
├─ frontend/           # статикалық беттер (сервер өзі береді)
├─ render.yaml         # Render Blueprint баптауы
├─ Dockerfile          # контейнер нұсқасы
└─ HOSTING.md          # хостингке қою нұсқаулығы (Neon + Render)
```

## Іске қосу

Бұл жоба **тек хостингте** істейді: деректердің жалғыз көзі — PostgreSQL
дерекқоры. Сервер жергілікті файлдан ештеңе оқымайды және жазбайды;
`DATABASE_URL` болмаса сервер әдейі тоқтайды.

Толық қадамдар (Neon құру, GitHub, Render деплой): **[HOSTING.md](HOSTING.md)**.

Қысқаша:

1. Neon-да Postgres жоба жасап, connection string алыңыз.
2. Репозиторийді GitHub-қа жүктеңіз.
3. Render → New Web Service → осы репозиторий.
4. Environment-ке `DATABASE_URL` (және `COOKIE_SECURE=true`) қосыңыз.
5. `https://<домен>/health` → `{"ok":true,...}` болуы керек.

## Әзірлеу циклы

Өзгеріс енгізген соң GitHub-қа push жасаңыз — Render өздігінен қайта
деплой жасайды. Жергілікті тексеру керек болса, Docker нұсқасын
қолданыңыз (HOSTING.md, 7-бөлім).

## Технологиялар

- Node.js 18+ (тәуелділік: тек `pg`)
- Парольдер — scrypt; сессиялар — HttpOnly cookie + дерекқор
- Статика беттері сервермен бірге беріледі (бөлек static хостинг қажет емес)

## AI (нақты модельге қосу)

AI мұғалім, ақылды конспект және тест сұрақтары **нақты таңдалған
AI моделінен** жауап алады — дайын жауаптар мен жасанды алгоритмдер жоқ.

- Кез келген **OpenAI-үйлесімді** провайдер: OpenAI, DeepSeek, OpenRouter,
  Ollama (жергілікті) және т.б.
- Баптау — **тек сервер ортасы (Environment)** арқылы, сайтта баптау беті жоқ:
  `AI_BASE_URL` + `AI_MODEL` + `AI_API_KEY` (қалауыңыз бойынша
  `AI_SYSTEM_PROMPT`, `AI_TEMPERATURE`, `AI_MAX_TOKENS`).
- `AI_API_KEY` дерекқорға жазылмайды, браузерге ешқашан жетпейді.
- Толық нұсқаулық: [HOSTING.md](HOSTING.md), 5a-қадам.

Тесттер:

```powershell
node backend/tests/smoke.js            # негізгі сервер (16 тексеру)
node backend/tests/smoke-ai.js         # AI маршруттары, mock-провайдермен (9 тексеру)
node backend/tests/agent-phase1.test.js # жоба контексті + файл іздеуші (15 тексеру)
```

## AI агенті: жоба контексті және файл іздеуші (Phase 1)

Агент жобаны әр сұраныста нөлден оқымайды: жобаның жинақы индексі
`.bilimai/project-context.json` файлында сақталады, ал келесі жинау тек
өзгерген файлдарды қайта оқиды (`path + size + mtime` бойынша салыстыру).

```powershell
node backend/agent/cli.js                  # индексті жаңарту + есеп
node backend/agent/cli.js --status         # индекстің күйі
node backend/agent/cli.js --digest         # модельге арналған қысқаша мәтін
node backend/agent/cli.js --find "ai"      # ақылды файл іздеуші
node backend/agent/cli.js --find "js" --dir backend --ext js --limit 5
```

- `backend/agent/project-context.js` — индексті жинау, сақтау, инкрементті жаңарту.
- `backend/agent/file-finder.js` — ұпайлаумен іздеу (`FileIndex` + бір реттік `findFiles`).
- `node_modules`, `.git`, `dist` және т.б. өткізіледі; екілік файлдар мазмұны
  бойынша емес, атауы бойынша табылады.
