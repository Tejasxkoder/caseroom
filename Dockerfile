# Production image for the CaseRoom live room server.
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first so Docker can cache this layer.
COPY package.json package-lock.json ./
RUN npm ci --include=dev

# The server runs TypeScript directly with tsx; it only needs the shared
# protocol and the pure game engine, not the React frontend.
COPY tsconfig.json ./
COPY shared ./shared
COPY server ./server
COPY src/game ./src/game

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-8080}/health" >/dev/null 2>&1 || exit 1

CMD ["npm", "run", "server"]
