# syntax=docker/dockerfile:1
# ClassX Platform - Enterprise Docker build

FROM node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS builder
WORKDIR /app
ARG GIT_SHA=dev
# Builder needs more heap than the runtime: Rollup now parses the lazy
# mermaid chunk graph (512MB OOM-aborts with exit 134 during vite build).
ENV NODE_OPTIONS=--max-old-space-size=1024
# Flaky-registry hardening: bulk `npm ci` resets sockets on constrained links.
# Retry with backoff and cap parallel sockets instead of failing the whole build.
ENV NPM_CONFIG_FETCH_RETRIES=6 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=20000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=120000 \
    NPM_CONFIG_MAXSOCKETS=4 \
    NPM_CONFIG_AUDIT=false \
    NPM_CONFIG_FUND=false
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
ENV VITE_API_BASE_URL=/api
# Only the SPA and generated server data are needed to build the bundle;
# copying the whole repo invalidated the build layer on every docs/content edit.
COPY web ./web
COPY server ./server
RUN npm run build && npm prune --omit=dev

FROM node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS runner
WORKDIR /app
ARG GIT_SHA=dev
ARG VERSION=1.0.0
ENV NODE_ENV=production
ENV NODE_OPTIONS=--max-old-space-size=512
ENV GIT_SHA=${GIT_SHA}
LABEL org.opencontainers.image.title="ClassX Platform" \
      org.opencontainers.image.description="CBSE Class X study platform with grounded tutor and RAG" \
      org.opencontainers.image.source="https://github.com/usp1904/classx-platform" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}"
COPY --chown=node:node --from=builder /app/server ./server
COPY --chown=node:node --from=builder /app/package.json ./package.json
COPY --chown=node:node --from=builder /app/package-lock.json ./package-lock.json
COPY --chown=node:node --from=builder /app/node_modules ./node_modules

# Drop root: runtime only reads app files and writes server/data/progress.json.
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:'+(process.env.PORT||8787)+'/api/health', r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "server/index.js"]
