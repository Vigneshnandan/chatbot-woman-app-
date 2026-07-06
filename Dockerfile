# syntax=docker/dockerfile:1

# ------------------------------------------------------------------------------
# Base: shared Node runtime
# ------------------------------------------------------------------------------
FROM node:20-alpine AS base
WORKDIR /app
ENV NODE_ENV=development
# tini for correct signal handling / graceful shutdown. openssl is required
# for Prisma: this Alpine ships OpenSSL 3.x, and without libssl present at
# `prisma generate` time, Prisma's own environment detection can't tell and
# silently guesses the wrong (older, incompatible) query-engine binary — see
# docs/deployment.md for the full failure mode this caused.
RUN apk add --no-cache tini openssl
ENTRYPOINT ["/sbin/tini", "--"]

# ------------------------------------------------------------------------------
# Dependencies: install with a warm, cacheable layer
# ------------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json* ./
# `npm ci` runs our own `postinstall` (`prisma generate`), which needs the
# schema present — without this, the deps stage fails outright.
COPY prisma ./prisma
RUN npm ci

# ------------------------------------------------------------------------------
# Development: hot-reload target used by docker-compose
# ------------------------------------------------------------------------------
FROM base AS development
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3000
CMD ["npm", "run", "start:dev"]

# ------------------------------------------------------------------------------
# Build: compile TypeScript to dist/
# ------------------------------------------------------------------------------
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm prune --omit=dev

# ------------------------------------------------------------------------------
# Production: minimal, non-root runtime image
# ------------------------------------------------------------------------------
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
# openssl (libssl.so.3) is required at runtime for Prisma's query engine to
# load at all — this stage starts fresh from node:20-alpine, not from `base`,
# so it needs its own copy of this, same reasoning as `base`'s.
RUN apk add --no-cache tini openssl
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json
# Migrations are NOT run here (see docs/deployment.md): this image is stateless
# and horizontally scalable, and running `prisma migrate deploy` from every
# replica's own startup is the wrong place for it — it belongs to a single
# deploy-pipeline step (see .github/workflows/ci.yml's deploy stage) that
# runs once before replicas roll out, not N times concurrently.
USER node
EXPOSE 3000
# Docker/ECS-level liveness signal (complements, doesn't replace, a K8s-style
# readiness/liveness probe hitting /health and /ready directly). Uses Node's
# own http module rather than curl/wget, which this alpine image doesn't ship.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:3000/health',(r)=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
