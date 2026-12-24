# 使用官方 Node.js 映像檔
FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat

# 安裝依賴
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json* .npmrc* ./
RUN npm ci || npm install --legacy-peer-deps

# 建置專案（啟用 Next.js standalone 輸出，自動裁剪正式執行所需的最小相依套件）
FROM base AS builder
WORKDIR /app
ENV NODE_ENV=production
ENV BUILD_STANDALONE=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# 執行環境（不再複製 680MB .next/cache 與整包 node_modules，映像大小減少約 1.1GB）
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME="0.0.0.0"
ENV PORT=3000

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 3000
CMD ["node", "server.js"]
