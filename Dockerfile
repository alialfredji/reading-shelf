FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
# ffmpeg turns the voice's raw audio into one MP3 per item
RUN apk add --no-cache ffmpeg && mkdir -p /data && chown node:node /data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY migrations ./migrations
COPY scripts/import.mjs ./scripts/import.mjs
COPY web ./web
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server/index.mjs"]
