# Stage 1: build the React frontend (web/). If it doesn't exist yet, ship the shared
# data files from web/public so the server still starts.
FROM node:24-slim AS web
WORKDIR /app/web
COPY web/ ./
RUN if [ -f package.json ]; then \
      (npm ci --no-audit --no-fund || npm install --no-audit --no-fund) && npm run build; \
    else \
      mkdir -p dist && cp -r public/. dist/ 2>/dev/null || true; \
    fi

# Stage 2: the server, serving the API and the built frontend on port 3000.
FROM node:24-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/ ./
COPY --from=web /app/web/dist /app/web/dist
# Real reports from the field are saved here (a volume in docker-compose.yml), writable by the node user.
RUN mkdir -p /app/server/state && chown node:node /app/server/state
USER node
EXPOSE 3000
CMD ["node", "index.js"]
