# BilimAI — хостингке қою нұсқаулығы

Бұл жоба **тек хостингте** істейді: бір Node сервері API-ді де, `frontend/`
беттерін де өзі береді. Деректер сервердің дискісіне жазылатын `db.json`
файлына емес, **PostgreSQL (Neon)** дерекқорына сақталады — платформа
қайта деплой жасаса да аккаунттар мен прогресс жоғалмайды.

Жергілікті `start.bat` файлы алынып тасталды: жобаның жергілікті режимі
жоқ. Сервер `DATABASE_URL` орнатылмаса әдейі іске қосылмайды.

---

## 1-қадам. Neon дерекқорын жасау

1. [neon.tech](https://neon.tech) сайтына кіріңіз (GitHub аккаунтымен болады).
2. **Create project** басыңыз — атауы мен регионы әдепкіде қалсын.
3. Жоба ашылғанда экранда **Connection string** көрінеді, мысалы:

   ```
   postgresql://neondb_owner:XXXXXXXX@ep-xxxxx-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```

4. Осы жолды көшіріп қойыңыз — ол **DATABASE_URL**. Оны ешкімге көрсетпеңіз
   және GitHub-қа жүктемеңіз.

---

## 2-қадам. Репозиторийді GitHub-қа жүктеу

```powershell
cd C:\Users\noutb\OneDrive\Desktop\BilimAI
git init
git add .
git commit -m "BilimAI: hosting-only edition"
```

Содан кейін GitHub-та жаңа репозиторий жасап (**Private** жеткілікті),
көрсетілген жолдарды орындаңыз:

```powershell
git remote add origin https://github.com/СІЗДІҢ-НИК/bilimai.git
git branch -M main
git push -u origin main
```

> `backend/data/db.json` және `.env` файлдары `.gitignore` арқылы
> репозиторийге түспейді — олар құпия.

---

## 3-қадам. Render-де Web Service жасау

1. [render.com](https://render.com) сайтына GitHub арқылы кіріңіз.
2. **New → Web Service** → BilimAI репозиторийін таңдаңыз.
3. Баптаулар:

| Өріс | Мәні |
|---|---|
| Runtime | **Node** |
| Root Directory | *(бос — түбір)* |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Instance Type | Free |

4. **Environment** бөліміне мына айнымалыларды қосыңыз:

| Key | Value |
|---|---|
| `DATABASE_URL` | 1-қадамда алған Neon connection string |
| `NODE_ENV` | `production` |
| `COOKIE_SECURE` | `true` |

5. **Create Web Service** басыңыз. Деплой 1–2 минут алады.

**Репозиторийде дайын `render.yaml` тұр**, сондықтан Render-де
**New → Blueprint** арқылы да болуы мүмкін — баптаулар өздігінен
қолданылады, тек `DATABASE_URL` мәнін енгізесіз.

---

## 4-қадам. Тексеру

Деплой аяқталғанда Render жоғарыдағы мекенжайды көрсетеді
(мысалы `https://bilimai.onrender.com`). Ашыңыз:

```
https://СІЗДІҢ-ДОМЕН/health
```

Жауап осылай болуы керек:

```json
{"ok":true,"status":"up","database":"connected","uptime":12,"version":2}
```

- `200` + `database: connected` → бәрі дайын, `/login.html` арқылы кіріңіз.
- `503` + `database: unreachable` → Render журналын (Logs) ашыңыз:
  ең жиі себеп — `DATABASE_URL` қате көшірілген немесе Neon жобасы
  уақытша ұйықтап қалған (Free Neon жобасы белсенділіксіз құлап, бірнеше
  минутта өзі оянады).

---

## 5-қадам. Бар аккаунттарды көшіру (міндетті емес)

Жергілікті `backend/data/db.json` ішінде сақталған аккаунттар бар болса,
оларды Neon-ға көшіруге болады:

1. Репозиторийде `backend/data/db.json` уақытша қолданылады: файлды
   `git add -f backend/data/db.json` деп қосуға **болмайды** — орнына
   келесі әдіс қауіпсіз.
2. Компьютерде бір рет:
   ```powershell
   $env:DATABASE_URL="NEON-CONNECTION-STRING"
   node backend/tools/import-db.js
   ```
   Скрипт `db.json` ішіндегі аккаунттар мен прогресс-тарихты `app_state`
   кестесіне көшіреді (бос база болса ғана). Сессиялар көшірілмейді.

Скрипт жұмысын бітірген соң ештеңе commit жасалмайды — дерекқор
таза қалады.

---

## 6-қадам. Домен (міндетті емес)

Render → **Settings → Custom Domains** → өз доменін қосу, DNS-те
көрсетілген CNAME жазбасын жасау. HTTPS сертификаты автоматты беріледі.

---

## 7. Басқа платформалар

| Платформа | Не істеу керек |
|---|---|
| **Railway** | Start: `npm start`; Variables-те `DATABASE_URL`; керек болса `PORT`-ты өзі береді |
| **Fly.io** | `fly launch` → Secrets-те `DATABASE_URL` |
| **Docker/VPS** | `docker build -t bilimai .` → `docker run -e DATABASE_URL=... -p 8080:8080 bilimai` |

## 8. Жиі қойылатын сұрақтар

**Аккаунттар деплойда жоғалады ма?**
Жоқ — олар Neon-да. Дәл осы мақсат үшін жергілікті файл режимі алынды.

**«Сервер іске қосылмады: дерекқорға қосылу мүмкін болмады — cannot execute CREATE TABLE in a read-only transaction» деп жатыр.**
Байланыс **оқуға ғана (read-only)** режимде ашылды — пароль дұрыс, бірақ
бұл connection string жазуға рұқсат бермейді. Neon-да мынаны тексеріңіз:

1. Neon → **Dashboard → Connect**: Branch = `main`, Database = `neondb`,
   Role = `neondb_owner`, **Read-only = өшірулі** болуы керек.
2. Егер connection string-те `role=neondb_read_only` немесе
   `-ro` / `read-replica` белгілері болса — бұл оқу ролі/репликасы.
   Оны қолданбаңыз.
3. Roles бөлімінде `neondb_owner` → **Reset password** басып, жаңа
   connection string-ті көшіріңіз.
4. Render → **Environment** → `DATABASE_URL` жаңартыңыз — Render өзі
   қайта деплой жасайды.

(Сервер мұндай жағдайды дәл анықтап, журналада `role=...`,
`read_only=...` мәліметтерін көрсетеді.)

**Free Render ұйықтайды ма?**
Иә, 15 минут сұраныс болмаса сервис ұйықтап, бірінші сұраныс 30–60
секунд кешігумен оянады. Neon Free де белсенділіксіз құлайды, бірақ
өзі оянады. Бұл — тегін тарифтің қасиеті, қате емес.
