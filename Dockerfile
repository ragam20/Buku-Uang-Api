# Builder

FROM node:22-alpine AS builder
WORKDIR  /app

RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN corepack prepare pnpm@9.0 --activate && pnpm install --frozen-lockfile
COPY . .

RUN pnpm build


# Production
FROM node:22-alpine
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./

RUN corepack prepare pnpm@9.0 --activate && pnpm install --frozen-lockfile

COPY --from=builder /app/dist ./dist

EXPOSE 3000

CMD [ "node", "dist/server.js" ]
