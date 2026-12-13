# syntax=docker/dockerfile:1

# ---------- Stage 1: install deps + build frontend ----------
FROM node:24-alpine AS builder

WORKDIR /app

# Accept Railway variables as build args
ARG VITE_FIREBASE_APPLET_CONFIG
ENV VITE_FIREBASE_APPLET_CONFIG=$VITE_FIREBASE_APPLET_CONFIG

RUN apk add --no-cache python3 make g++ postgresql-client

COPY package.json package-lock.json* bun.lock* ./

# RUN npm ci
RUN npm install --ignore-scripts

COPY . .

RUN npm run build

# ---------- Stage 2: runtime ----------
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

RUN apk add --no-cache postgresql-client bash

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src ./src
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/vite.config.ts ./vite.config.ts
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/src/db/drizzle.config.ts ./src/db/drizzle.config.ts

# Firebase config — needed at runtime by firebase-admin.ts
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

RUN npm i -g tsx

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["tsx", "server.ts"]
