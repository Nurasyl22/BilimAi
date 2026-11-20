# ---- BilimAI: хостинг контейнері ----
# Сервер өзі frontend/ бумасын береді және деректі PostgreSQL-де сақтайды.
FROM node:20-alpine

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0

WORKDIR /app

# Тәуелділіктер (pg) — package.json өзгермесе, қабат кэштеледі
COPY backend/package.json backend/package-lock.json ./backend/
RUN npm --prefix backend ci --omit=dev || npm --prefix backend install --omit=dev

# Код
COPY backend ./backend
COPY frontend ./frontend

# Деректер дискіде емес, PostgreSQL-де — VOLUME қажет емес.
# Дегенмен буманы жасаймыз: import-db.js құралы мен seed оқу құқығы үшін.
RUN mkdir -p /app/backend/data && chown -R node:node /app
USER node

EXPOSE 8080

# Платформа /health арқылы тексере алады (қосылым дерекқорды да тексереді)
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||8080)+'/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

CMD ["node", "backend/server.js"]
