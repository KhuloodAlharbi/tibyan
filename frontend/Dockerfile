# Tibyan web app (Next.js, plus the compliance agent and worker from ../backend).
# Build from the repository root (the context must include backend/ and docs/schemas/):
#   docker build -f frontend/Dockerfile -t tibyan-frontend .
# Server settings come from environment variables given to the container.

# ---- Build stage ------------------------------------------------------------
FROM node:22-bookworm-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app/frontend

# Dependencies first, so code changes do not reinstall them. Install scripts are
# skipped here because they need backend/; "npm run build" runs them (prebuild).
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts

COPY frontend/ ./
COPY backend/ ../backend/
COPY docs/schemas/ ../docs/schemas/

# NEXT_PUBLIC_* values are written into the browser code at build time.
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL

# Build, then drop dev dependencies and the build cache.
RUN npm run build \
    && npm prune --omit=dev --ignore-scripts \
    && rm -rf .next/cache

# ---- Runtime stage ----------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

# Chromium prints the compliance PDFs (backend/compliance-agent/pdf.ts finds
# /usr/bin/chromium); Noto fonts provide the Arabic glyphs.
# Chrome's sandbox does not start in a default container, so it is turned off
# through Debian's flags file. Safe here: Chromium only renders our own HTML,
# with network lookups blocked by pdf.ts.
RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium fonts-noto-core \
    && rm -rf /var/lib/apt/lists/* \
    && echo 'export CHROMIUM_FLAGS="$CHROMIUM_FLAGS --no-sandbox --disable-dev-shm-usage"' > /etc/chromium.d/docker

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000
WORKDIR /app/frontend

COPY --from=build --chown=node:node /app/frontend ./

# backend/logs.ts writes the app's log files to /app/backend/logs.
# The non-root user cannot create folders in /app, so create it here.
RUN mkdir -p /app/backend/logs && chown node:node /app/backend/logs

# The official Node image's non-root user.
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]
