FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY server ./server
COPY public ./public

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data
ENV XCRATCH_CACHE_DIR=/data/xcratch-cache

VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "server/index.js"]
