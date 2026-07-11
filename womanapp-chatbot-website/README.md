# WomanApp Chatbot Website

Standalone chat UI for the WomanApp AI assistant. Built with Vite + React 19 + Tailwind CSS v4.

## Prerequisites

- Node.js >= 20
- The WomanApp backend running somewhere (this project calls its REST + WebSocket APIs)

## Development

```bash
npm install
npm run dev          # boots at http://localhost:5173
```

## Build-time environment variables

**Vite bakes env vars into the JS bundle at build time.** There is no runtime `.env` file on the server. To point at a different backend you must rebuild.

| Variable | Default | Required |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | Yes |
| `VITE_WS_URL` | `http://localhost:3000` | Yes |

Set them in a `.env` file (git-ignored) or pass them inline:

```bash
VITE_API_BASE_URL=https://api.example.com/api/v1 \
VITE_WS_URL=https://api.example.com \
npm run build
```

Or add a `.env.production` file in the project root (checked into repo or set in your CI/deploy platform):

```
VITE_API_BASE_URL=https://api.example.com/api/v1
VITE_WS_URL=https://api.example.com
```

## Build

```bash
npm run build       # produces dist/
```

The output is a pure static site — HTML, JS, CSS. No Node server needed. Deploy `dist/` to any CDN or static host.

## Deploy to Vercel

This repo includes `vercel.json`. Connect it to Vercel and set the two `VITE_*` environment variables in the Vercel project dashboard. The build command and output directory are pre-configured.

## Token handoff (URL fragment)

The main app can link to this site pre-authenticated via a URL fragment:

```
https://<chatbot-site>/#access=<accessToken>&refresh=<refreshToken>&expires=<seconds>
```

All three parameters are required. The fragment is parsed on load and scrubbed from the URL via `history.replaceState`. If absent, the user sees the login page.

## CORS

The backend's `CORS_ORIGINS` environment variable must include this site's deployed origin. If it doesn't, every API call will fail with a CORS error that may appear as a generic network error in the browser console. Add the domain to the backend's `.env`:

```
CORS_ORIGINS=https://your-chatbot-site.vercel.app
```
