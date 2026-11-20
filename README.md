# BilimAI

Ақылды оқу көмекшісі — бір Node серверінде frontend + backend,
деректері PostgreSQL (Neon) дерекқорында.

## Құрылым

```
BilimAI/
├─ backend/            # Node сервері (тәуелділігі: тек pg)
│  ├─ server.js        # HTTP сервер: беттер, күзет, health
│  ├─ routes/api.js    # /api/* маршруттары
│  ├─ routes/ai.js     # /api/ai/* — чат (SSE), конспект, тест, баптаулар
│  ├─ lib/store.js     # PostgreSQL қоймасы (app_state, JSONB)
│  ├─ lib/auth.js      # scrypt-хэш, сессиялар, cookie
│  ├─ lib/ai-provider.js    # OpenAI-үйлесімді провайдермен байланыс
│  ├─ lib/ai-settings.js    # AI баптаулары (дерекқорда)
│  ├─ lib/secure-store.js   # API кілтін AES-256-GCMмен шифрлау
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
- Баптау — сайттағы **«AI баптаулары»** бетінде (тек `ADMIN_GMAIL`
  орта айнымалысындағы email-ге): Base URL + Модель + API Key.
- API кілті дерекқорда **AES-256-GCM** арқылы шифрланады; браузерге
  толық мәні ешқашан қайтарылмайды. Шифрлау кілті — `AI_ENCRYPTION_KEY`
  орта айнымалысы (мәжбүрлі емес, бірақ қосылуы ұсынылады).
- Толық нұсқаулық: [HOSTING.md](HOSTING.md), 5a-қадам.

Тесттер:

```powershell
node backend/tests/smoke.js      # негізгі сервер (16 тексеру)
node backend/tests/smoke-ai.js   # AI маршруттары, mock-провайдермен (12 тексеру)
```
