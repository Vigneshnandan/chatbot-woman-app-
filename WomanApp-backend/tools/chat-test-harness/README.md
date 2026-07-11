# Chatbot API Test Harness

Standalone dev tool for testing chatbot API endpoints against the running
backend. No build step — just serve the HTML file.

## Quick start

**1. Start the backend** (from `WomanApp-backend/`):

```bash
docker compose up -d postgres redis
npm run start:dev
```

The API listens on `http://localhost:3000`. Swagger docs at
`http://localhost:3000/api/docs`.

**2. Serve the test harness** (from any directory — pick ONE):

```bash
# Option A — npx serve (recommended)
npx serve tools/chat-test-harness -l 5500

# Option B — Python
python -m http.server 5500 -d tools/chat-test-harness

# Option C — Node http-server
npx http-server tools/chat-test-harness -p 5500
```

Open `http://localhost:5500` in your browser.

## CORS

The `.env` must include the test harness origin in `CORS_ORIGINS`.
For port 5500 it's already there:

```
CORS_ORIGINS=http://localhost:3000,http://localhost:5500
```

Restart the backend after changing this value.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Page doesn't load at `:5500` | No static server running | Run `npx serve tools/chat-test-harness -l 5500` |
| "CORS error" alert | Origin missing from `CORS_ORIGINS` | Add it to `.env` and restart backend |
| "Failed to fetch" / no response | Backend not running | Check `docker ps` and `npm run start:dev` |
| Login returns 401 | User doesn't exist or wrong password | Register via Swagger UI first, or check credentials |
| Works in REST but not WS | Socket.IO connection issue | Check browser console; ensure `cors: { origin: '*' }` in gateway |

## What you can do

- Log in with any registered user
- Browse, create, and delete conversations (sidebar)
- Send messages via REST or WebSocket streaming (toggle at top of chat card)
- Confirm/reject proposed tool actions (water logging, mood, symptom)
- Flag assistant messages
- Inspect every request/response in the collapsible Debug Log (bottom)
