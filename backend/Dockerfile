# Production image for the CMS backend (Express + Mongoose).
# Secrets are never baked in: Render injects env vars at runtime, and locally
# run with `docker run --env-file .env ...`.
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first so this layer is cached between code changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# server.js writes to ./uploads; run as the unprivileged node user.
RUN mkdir -p uploads && chown -R node:node /app
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-5000}/api/health" > /dev/null || exit 1

CMD ["node", "server.js"]
