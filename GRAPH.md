# BilimAI — Графический обзор

> **Статус:** Продакшн-готов | **Тип:** AI-платформа для обучения | **Приоритет:** ⭐⭐⭐⭐

---

## 📊 Ключевые метрики

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2a78d6', 'primaryTextColor': '#0b0b0b', 'primaryBorderColor': '#c3c2b7', 'lineColor': '#c3c2b7', 'secondaryColor': '#fcfcfb', 'tertiaryColor': '#f9f9f7'}}}%%
pie title Состав кодовой базы
    "Backend (Node.js, routes, lib, agent)" : 70
    "Frontend (статика)" : 10
    "Конфиг (render.yaml, Dockerfile, HOSTING.md)" : 10
    "Тесты" : 10
```

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2a78d6', 'primaryTextColor': '#0b0b0b', 'primaryBorderColor': '#c3c2b7', 'lineColor': '#c3c2b7', 'secondaryColor': '#fcfcfb', 'tertiaryColor': '#f9f9f7'}}}%%
bar title Тестовое покрытие (40 тестов)
    x-axis [Smoke Server, Smoke AI, Agent Phase 1]
    y-axis "Тестов" 0 --> 20
    series "Кол-во" [16, 9, 15]
```

---

## 🏗️ Архитектура

```mermaid
flowchart LR
    subgraph Client["🌐 Браузер"]
        UI[Frontend Pages]
    end
    
    subgraph Server["⚙️ Node.js HTTP Server"]
        Routes_API[routes/api.js<br/>/api/*]
        Routes_AI[routes/ai.js<br/>/api/ai/* SSE]
        Lib_Store[lib/store.js<br/>PostgreSQL JSONB]
        Lib_Auth[lib/auth.js<br/>scrypt + Cookie]
        Lib_AI[lib/ai-provider.js<br/>OpenAI-compat]
        Lib_AISettings[lib/ai-settings.js<br/>Env-only config]
        Lib_Utils[lib/utils.js]
    end
    
    subgraph Agent["🤖 AI Agent (Phase 1)"]
        Agent_Context[project-context.js<br/>Индексация]
        Agent_Finder[file-finder.js<br/>Scoring поиск]
        Agent_CLI[cli.js<br/>CLI интерфейс]
    end
    
    subgraph DB["🗄️ Neon PostgreSQL"]
        AppState[(app_state JSONB)]
    end
    
    subgraph External["☁️ Внешние"]
        AI_Provider[OpenAI-compat API]
    end
    
    UI --> Routes_API
    UI --> Routes_AI
    Routes_API --> Lib_Store
    Routes_API --> Lib_Auth
    Routes_AI --> Lib_AI
    Routes_AI --> Lib_AISettings
    Lib_Store --> AppState
    Lib_AI --> AI_Provider
    Lib_Utils --> Routes_API
    Lib_Utils --> Routes_AI
    
    Agent_Context --> Agent_CLI
    Agent_Finder --> Agent_CLI
    Agent_CLI -.->|Читает| Routes_API
    Agent_CLI -.->|Читает| Routes_AI
    Agent_CLI -.->|Читает| Lib_Store
    
    style Server fill:#fff3e0,stroke:#eb6834
    style Agent fill:#f3e5f5,stroke:#e87ba4
    style DB fill:#e8f5e9,stroke:#1baf7a
```

---

## 📁 Структура проекта

```mermaid
graph TD
    Root[BilimAI]
    
    Root --> Backend[backend/]
    Root --> Frontend[frontend/]
    Root --> Config[Конфигурация]
    Root --> Docs[Документация]
    
    Backend --> Server[server.js]
    Backend --> Routes[routes/]
    Backend --> Lib[lib/]
    Backend --> Agent[agent/]
    Backend --> Tests[tests/]
    
    Routes --> API[api.js]
    Routes --> AI[ai.js]
    
    Lib --> Store[store.js]
    Lib --> Auth[auth.js]
    Lib --> AIProvider[ai-provider.js]
    Lib --> AISettings[ai-settings.js]
    Lib --> Utils[utils.js]
    
    Agent --> Context[project-context.js]
    Agent --> Finder[file-finder.js]
    Agent --> CLI[cli.js]
    
    Tests --> Smoke[smoke.js 16]
    Tests --> SmokeAI[smoke-ai.js 9]
    Tests --> AgentTest[agent-phase1.test.js 15]
    
    Config --> RenderY[render.yaml]
    Config --> Docker[Dockerfile]
    
    Docs --> Hosting[HOSTING.md]
    Docs --> Readme[README.md]
```

---

## 🤖 AI Agent (Phase 1) — Уникальная фича

```mermaid
flowchart TD
    subgraph CLI["🖥️ CLI Команды"]
        CMD1[node backend/agent/cli.js<br/>Индекс + отчет]
        CMD2[node backend/agent/cli.js --status<br/>Состояние индекса]
        CMD3[node backend/agent/cli.js --digest<br/>Контекст для модели]
        CMD4[node backend/agent/cli.js --find \"ai\"<br/>Умный поиск]
        CMD5[node backend/agent/cli.js --find \"js\" --dir backend --ext js --limit 5]
    end
    
    subgraph Core["🔧 Ядро агента"]
        Index[project-context.js<br/>Инкрементальная индексация<br/>path + size + mtime<br/>.bilimai/project-context.json]
        Finder[file-finder.js<br/>Scoring алгоритм<br/>FileIndex + findFiles]
        Exclude[Исключения:<br/>node_modules, .git, dist<br/>binary files]
    end
    
    subgraph Output["📤 Результаты"]
        JSON[project-context.json<br/>Файловая структура + мета]
        Digest[Краткий дайджест для LLM]
        Found[Найденные файлы со скором]
    end
    
    CLI --> Core
    Core --> Output
    
    style CLI fill:#e3f2fd,stroke:#2a78d6
    style Core fill:#fff3e0,stroke:#eb6834
    style Output fill:#e8f5e9,stroke:#1baf7a
```

### Принцип работы агента
```mermaid
sequenceDiagram
    participant User as Пользователь/ИИ
    participant CLI as agent/cli.js
    participant Index as project-context.js
    participant Finder as file-finder.js
    participant FS as Файловая система
    
    User->>CLI: --find "auth"
    CLI->>Index: loadOrBuildIndex()
    Index->>FS: Проверка .bilimai/project-context.json
    Index->>Index: Сравнение mtime + size
    Index->>FS: Чтение измененных файлов
    Index->>Index: Обновление индекса
    Index-->>CLI: FileIndex
    CLI->>Finder: findFiles(query, index)
    Finder->>Finder: Scoring (name match, path, ext)
    Finder-->>CLI: Ranked results
    CLI-->>User: Топ-N файлов
```

---

## 🔐 Авторизация и AI конфигурация

```mermaid
flowchart LR
    subgraph Auth["🔐 lib/auth.js"]
        Scrypt[scrypt хеш паролей]
        Session[Сессии в БД]
        Cookie[HttpOnly Cookie<br/>SameSite=Lax]
    end
    
    subgraph AIConfig["🤖 AI Настройки (ТОЛЬКО ENV)"]
        BaseURL[AI_BASE_URL]
        Model[AI_MODEL<br/>Можно несколько через запятую]
        Key[AI_API_KEY<br/>Не в БД, не в браузер]
        Prompt[AI_SYSTEM_PROMPT]
        Temp[AI_TEMPERATURE]
        Tokens[AI_MAX_TOKENS]
    end
    
    subgraph Provider["🔌 lib/ai-provider.js"]
        OpenAI[OpenAI SDK совместимость]
        Stream[SSE Streaming]
        MultiModel[Round-robin модели]
        NoFallback[Нет fallback провайдеров]
    end
    
    Auth --> Session
    Session --> Cookie
    AIConfig --> Provider
    Provider --> OpenAI
    Provider --> Stream
    Provider --> MultiModel
```

**Поддерживаемые провайдеры:** OpenAI, DeepSeek, OpenRouter, Ollama (local), любой OpenAI-совместимый

---

## 🚀 Деплой (Render + Neon)

```mermaid
flowchart TB
    subgraph Source["📦 Исходники"]
        GitHub[GitHub Repository]
    end
    
    subgraph Deploy["🚀 Render Web Service"]
        RootDir[Root Directory: ./]
        Build[Build: npm install]
        Start[Start: npm start]
        Env[Environment Variables]
    end
    
    subgraph Database["🗄️ Neon PostgreSQL"]
        PG[PostgreSQL]
        AppState[app_state таблица]
    end
    
    subgraph Docker["🐳 Альтернатива"]
        Dockerfile[Dockerfile]
        Compose[docker-compose.yml]
    end
    
    GitHub -->|Push| Deploy
    Deploy -->|Auto Deploy| Database
    Deploy -->|Reads| Env
    Docker -.->|Local/Prod| Database
    
    Env -.->|DATABASE_URL<br/>COOKIE_SECRET<br/>AI_BASE_URL<br/>AI_MODEL<br/>AI_API_KEY<br/>COOKIE_SECURE=true| Deploy
    
    style Deploy fill:#e3f2fd,stroke:#2a78d6
    style Database fill:#e8f5e9,stroke:#1baf7a
    style Docker fill:#f3e5f5,stroke:#e87ba4
```

---

## 📡 API Эндпоинты

```mermaid
graph LR
    subgraph Health["🏥 Health"]
        H1[GET /health]
    end
    
    subgraph Auth["🔐 Auth"]
        A1[POST /api/auth/register]
        A2[POST /api/auth/login]
        A3[POST /api/auth/logout]
        A4[GET /api/auth/session]
    end
    
    subgraph AI["🤖 AI (SSE)"]
        AI1[POST /api/ai/chat<br/>stream: true → SSE]
        AI2[POST /api/ai/summary<br/>Конспект]
        AI3[POST /api/ai/test<br/>Генерация тестов]
    end
    
    subgraph Agent["🤖 Agent API"]
        AG1[GET /api/agent/context<br/>Digest для модели]
        AG2[GET /api/agent/find<br/>Поиск файлов]
    end
    
    style AI fill:#f3e5f5,stroke:#e87ba4
    style Agent fill:#fff3e0,stroke:#eb6834
```

---

## 🧪 Тестирование

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2a78d6', 'primaryTextColor': '#0b0b0b', 'primaryBorderColor': '#c3c2b7', 'lineColor': '#c3c2b7', 'secondaryColor': '#fcfcfb', 'tertiaryColor': '#f9f9f7'}}}%%
pie title Тесты по категориям
    "Smoke Server (базовый сервер)" : 40
    "Smoke AI (mock провайдер)" : 22
    "Agent Phase 1 (контекст + поиск)" : 38
```

**Команды:**
```powershell
# Все тесты
cd backend && node --test tests/*.test.js

# Отдельно
node backend/tests/smoke.js              # 16 тестов сервера
node backend/tests/smoke-ai.js           # 9 тестов AI (mock)
node backend/tests/agent-phase1.test.js  # 15 тестов агента
```

---

## 🔄 Сравнение с «Шешен сөз»

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#2a78d6', 'primaryTextColor': '#0b0b0b', 'primaryBorderColor': '#c3c2b7', 'lineColor': '#c3c2b7', 'secondaryColor': '#fcfcfb', 'tertiaryColor': '#f9f9f7'}}}%%
quadrantChart
    title BilimAI vs Шешен сөз
    x-range 0 1
    y-range 0 1
    quadrant-1 "BilimAI лучше"
    quadrant-2 "Оба сильные"
    quadrant-3 "Оба слабые"
    quadrant-4 "Шешен сөз лучше"
    "Агентская архитектура": [0.9, 0.8]
    "AI гибкость": [0.8, 0.7]
    "Frontend готовность": [0.3, 0.9]
    "Контент/Данные": [0.2, 0.95]
    "Тестовое покрытие": [0.4, 0.8]
    "Документация": [0.6, 0.85]
    "Геймификация": [0.1, 0.9]
    "Продакшн зрелость": [0.6, 0.9]
```

---

## 🎯 Планы развития

```mermaid
gantt
    title BilimAI Roadmap
    dateFormat  YYYY-MM-DD
    axisFormat  %m/%Y
    
    section Agent Phase 2+
    Инструменты (read/write/exec)  :agent1, 2026-11-22, 30d
    Multi-agent оркестрация         :agent2, after agent1, 30d
    
    section Frontend MVP
    Чат интерфейс (как ai.html)     :fe1, 2026-12-01, 21d
    Agent веб-интерфейс             :fe2, after fe1, 21d
    Настройки AI в UI               :fe3, after fe2, 14d
    
    section RAG / Vector Search
    pgvector интеграция             :rag1, 2027-01-15, 21d
    Индексация контента             :rag2, after rag1, 14d
    Hybrid search (BM25 + Vector)   :rag3, after rag2, 21d
    
    section DevOps
    GitHub Actions CI               :dev1, 2026-11-22, 14d
    OpenAPI/Swagger Docs            :dev2, after dev1, 14d
    Monitoring                      :dev3, 2027-01-01, 14d
```

---

## ⚡ Быстрые команды для ИИ

```bash
# Установка и запуск
cd backend && npm install && npm start

# Тесты
cd backend && node --test tests/*.test.js

# Агент CLI
node backend/agent/cli.js                  # Полный индекс + отчет
node backend/agent/cli.js --status         # Статус индекса
node backend/agent/cli.js --digest         # Контекст для LLM
node backend/agent/cli.js --find "auth"    # Поиск файлов про auth
node backend/agent/cli.js --find "test" --dir backend --ext js --limit 10

# Docker (если нужен локальный продакшн-подобный)
docker build -t bilimai .
docker run -p 3000:3000 --env-file .env bilimai

# Health check
curl http://localhost:3000/health
```

---

## 🎯 Приоритеты для следующей сессии

| # | Задача | Сложность | Время | Зависимости |
|---|--------|-----------|-------|-------------|
| 1 | **GitHub Actions CI** | 🟡 Средняя | 1 день | Нет |
| 2 | **Frontend MVP — Чат** | 🔴 Высокая | 2-3 недели | AI API готов |
| 3 | **Agent Phase 2 — Tools** | 🔴 Высокая | 3-4 недели | Phase 1 готов |
| 4 | **pgvector + RAG** | 🔴 Высокая | 3-4 недели | Neon поддерживает |
| 5 | **OpenAPI Документация** | 🟢 Низкая | 1 день | API стабилен |

---

## 💡 Уникальные преимущества BilimAI

1. **Agent-first архитектура** — код проекта индексируется и доступен LLM как контекст
2. **Env-only AI конфиг** — никаких секретов в БД/фронтенде, безопасность по умолчанию
3. **Round-robin модели** — можно указать несколько моделей через запятую для отказоустойчивости
4. **Нет Express** — легкий чистый `node:http`, меньше зависимостей
5. **Docker-ready** — можно запускать где угодно, не только Render

---

*Создано: 2026-11-22 | Для быстрого контекста ИИ при работе с проектом*