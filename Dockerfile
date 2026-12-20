# Base
FROM node:22-alpine AS base

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Development
FROM base AS development

ENV APP_ENV=development

RUN pnpm install --frozen-lockfile

COPY . .

EXPOSE 3000

CMD ["pnpm", "dev"]

# Builder
FROM development AS builder

RUN pnpm build

# Production
FROM base AS production

ENV APP_ENV=production

RUN pnpm install --prod --frozen-lockfile

COPY --from=builder /app/dist ./dist

EXPOSE 3000

CMD ["node", "dist/server.js"]
