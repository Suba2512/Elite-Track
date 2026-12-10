# Stage 1: Build Obj3 backend and frontend dist assets
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY Obj3 ./Obj3

ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ARG VITE_API_BASE_URL="/api"
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN npm run build:backend && npm run build

# Stage 2: Production Backend Runtime
FROM node:24-alpine AS backend
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=5000
ENV DATABASE_PATH=/app/Obj3/data/elitetrack.db

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/Obj3/dist ./Obj3/dist
COPY --from=builder /app/Obj3/src/db/schema.sql ./Obj3/dist/db/schema.sql
COPY --from=builder /app/Obj3/src/db/schema.sql ./Obj3/src/db/schema.sql
COPY --from=builder /app/Obj3/package.json ./Obj3/package.json

RUN mkdir -p /app/Obj3/data && chown -R node:node /app
USER node

EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/health || exit 1

CMD ["node", "Obj3/dist/server.js"]

# Stage 3: Production Frontend Nginx Runtime
FROM nginx:1.27-alpine AS frontend
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ || exit 1
