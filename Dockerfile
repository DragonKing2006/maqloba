# Maqlouba multiplayer server. Node 24 runs the TypeScript server directly (type stripping).
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY src/shared ./src/shared
EXPOSE 8080
CMD ["node", "server/index.ts"]
