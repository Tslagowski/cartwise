# Public browser evidence runtime. Project programs execute without credentials.
FROM node:22-bookworm-slim
ARG PLAYWRIGHT_VERSION=1.64.0-alpha-1790635538000
ARG PNPM_VERSION=10.28.0
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/playwright-browsers
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g "pnpm@${PNPM_VERSION}" \
  && npm install --prefix /opt/browser-tools --save-exact "@playwright/test@${PLAYWRIGHT_VERSION}" \
  && /opt/browser-tools/node_modules/.bin/playwright install --with-deps chromium webkit \
  && chmod -R a+rX /opt/browser-tools /opt/playwright-browsers \
  && ln -s /opt/browser-tools/node_modules/.bin/playwright /usr/local/bin/runner-playwright \
  && npm cache clean --force
COPY docker/browser-ci.cjs /opt/browser-tools/ci.cjs
COPY docker/browser-ci.playwright.cjs /opt/browser-tools/ci.playwright.cjs
COPY docker/browser-ci-server.cjs /opt/browser-tools/ci-server.cjs
COPY docker/browser-ci-flows.spec.cjs /opt/browser-tools/ci-flows.spec.cjs
COPY apps/server/src/browser/config.ts /opt/browser-tools/contracts/browser/config.ts
COPY apps/server/src/pipeline/merge.ts /opt/browser-tools/contracts/pipeline/merge.ts
RUN mkdir -p /workspace /output && chown -R node:node /workspace /output
USER node
WORKDIR /workspace
