FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p data uploads && chown -R node:node /app
# data/ and uploads/ hold everything you edit — mount a volume here.
VOLUME ["/app/data", "/app/uploads"]
EXPOSE 3000
USER node
CMD ["node", "server/index.js"]
