# BilimAI — ережелер

- Пайдаланушыға жауапты тек қазақ тілінде жаз; кодтың атауларын, API мәндерін және кітапхана аттарын аударма.

## Жобаны тез қарау және файл табу

- Алдымен `.bilimai/project-context.json` индексін пайдаланып, файл атауы мен жобаның қысқа құрылымын қара.
- Файл іздеу: `node backend/agent/cli.js --find "сұрау" --limit 5`.
- Каталог пен кеңейтіммен шектеу: `node backend/agent/cli.js --find "api" --dir backend --ext js --limit 5`.
- Индекстің күйін қарау: `node backend/agent/cli.js --status`. `--find` индексін өзі инкрементпен жаңартады.
- Іздеу мәтіні керек болғанда ғана `rg -n -F "нақты мәтін" backend/routes` сияқты нақты каталогтан ізде; `node_modules`, `.git`, `dist`, `build`, `coverage` бумаларын қоспа.
- Алдымен іздеу нәтижесін оқы, содан кейін тек сәйкес файлдың қажетті жолдарын аш. Үлкен файлдарды толық шығарма.
- Іздеу аяқталған соң жауапта бірнеше маңызды файл жолын ғана ата.

## Жылдам командалар

```powershell
node backend/agent/cli.js --status
node backend/agent/cli.js --find "auth" --limit 5
node backend/agent/cli.js --find "chat" --dir backend --ext js --limit 5
```
