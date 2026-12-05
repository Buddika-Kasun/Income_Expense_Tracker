# syntax=docker/dockerfile:1

# ---------- Stage 1: install deps + build frontend ----------
FROM node:26-alpine AS builder

WORKDIR /app

# Install native build deps needed by pg / esbuild on Alpine
RUN apk add --no-cache python3 make g++ postgresql-client

# Copy manifests first for better layer caching
COPY package.json package-lock.json* bun.lock* ./

# Install ALL deps (need dev deps to run vite build)
RUN npm ci

# Copy source
COPY . .

# Build the frontend (outputs to ./dist per vite.config.ts)
RUN npm run build

# ---------- Stage 2: runtime ----------
FROM node:26-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Runtime needs psql for the migrate/seed entrypoint
RUN apk add --no-cache postgresql-client bash

# Copy package manifests + install only production deps
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy built frontend + server source
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src ./src
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/vite.config.ts ./vite.config.ts

# Copy drizzle migrations + config
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/src/db/drizzle.config.ts ./src/db/drizzle.config.ts

# Install tsx + drizzle-kit globally so the entrypoint can run TS files and migrations
RUN npm i -g tsx drizzle-kit@0.31.11

# Entrypoint script: waits for DB → migrates → seeds once → starts server
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["tsx", "server.ts"]