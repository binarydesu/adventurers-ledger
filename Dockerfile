# syntax=docker/dockerfile:1

# --- Build stage: bundle the web client ----------------------------------------------------------
FROM node:26-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client ./client
COPY shared ./shared
# The hosted edition uses modules of the server, and Vite reads them for each edition.
COPY server ./server
# The Vite config imports them.
COPY scripts/build-version.mjs scripts/hosted-sw.mjs scripts/legal-page.mjs ./scripts/
RUN npm run build

# --- Runtime stage: the server needs no npm packages (Node built-ins only) -----------------------
FROM node:26-alpine
LABEL org.opencontainers.image.title="Adventurer's Ledger" \
      org.opencontainers.image.description="Self-hosted D&D 5e character builder, sheet and party tracker that reads 5etools data" \
      org.opencontainers.image.licenses="MIT"

# npm and yarn are not needed at runtime; removing them shrinks the attack surface.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && mkdir -p /data && chown node:node /data && chmod 700 /data

WORKDIR /app
COPY --chown=root:root package.json ./
COPY --chown=root:root server ./server
COPY --chown=root:root shared ./shared
COPY --chown=root:root scripts/backup.mjs ./scripts/backup.mjs
COPY --from=build --chown=root:root /src/client/dist ./client/dist

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    STORAGE_DIR=/data \
    STATIC_DIR=/app/client/dist

# The app files belong to root and are read-only for the service user; only /data is writable.
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD ["node", "server/healthcheck.js"]
CMD ["node", "server/index.js"]
