# syntax=docker/dockerfile:1

# ------------------------------------------------------------------------------
# Base: shared Node runtime
# ------------------------------------------------------------------------------
FROM node:20-alpine AS base
WORKDIR /app
ENV NODE_ENV=development
# tini for correct signal handling / graceful shutdown
RUN apk add --no-cache tini
ENTRYPOINT ["/sbin/tini", "--"]

# ------------------------------------------------------------------------------
# Dependencies: install with a warm, cacheable layer
# ------------------------------------------------------------------------------
FROM base AS deps
COPY package.json package-lock.json* ./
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
RUN apk add --no-cache tini
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json
USER node
EXPOSE 3000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
