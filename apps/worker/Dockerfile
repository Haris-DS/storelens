# StoreLens worker — Playwright + BullMQ consumers.
# Build from the repository root:  docker build -f apps/worker/Dockerfile -t storelens-worker .
# The Playwright base image pins Chromium to the Playwright version in package.json.
FROM mcr.microsoft.com/playwright:v1.64.1-noble AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NODE_ENV=production CI=true
RUN npm i -g pnpm@10

WORKDIR /app

# Install dependencies first (layer cache), then copy sources.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/checks/package.json packages/checks/
RUN pnpm install --frozen-lockfile --prod=false --filter @storelens/worker...

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY packages/checks packages/checks
COPY apps/worker apps/worker

RUN pnpm --filter @storelens/db db:generate

# Non-root user provided by the Playwright image.
USER pwuser
EXPOSE 8080
CMD ["pnpm", "--filter", "@storelens/worker", "start"]
