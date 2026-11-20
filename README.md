# BilimAI

Ақылды оқу көмекшісі — бір Node серверінде frontend + backend,
деректері PostgreSQL (Neon) дерекқорында.

## Құрылым

```
BilimAI/
├─ backend/            # Node сервері (тәуелділігі: тек pg)
│  ├─ server.js        # HTTP сервер: беттер, күзет, health
│  ├─ routes/api.js    # /api/* маршруттары
│  ├─ lib/store.js     # PostgreSQL қоймасы (app_state, JSONB)
│  ├─ lib/auth.js      # scrypt-хэш, сессиялар, cookie
│  ├─ lib/utils.js     # JSON көмекшілері, валидация
│  ├─ tools/import-db.js  # жергілікті db.json → Neon көшіргіш
│  └─ .env.example     # орта айнымалыларының үлгісі
├─ frontend/           # статикалық беттер (сервер өзі береді)
├─ render.yaml         # Render Blueprint баптауы
├─ Dockerfile          # контейнер нұсқасы
└─ HOSTING.md          # хостингке қою нұсқаулығы (Neon + Render)
```

## Іске қосу

Бұл жоба **тек хостингте** істейді: деректер сервердің дискісіне емес,
PostgreSQL-ге жазылады. Жергілікті файл режимі мен `start.bat` алынып
тастылды — `DATABASE_URL` болмаса сервер әдейі тоқтайды.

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
