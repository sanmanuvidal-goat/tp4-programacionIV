FROM node:22-alpine

WORKDIR /app

COPY package.json tsconfig.json codegen.ts ./
RUN npm install --no-audit --no-fund

COPY src ./src
COPY scripts ./scripts
COPY tests ./tests
COPY docker-compose.yml Dockerfile ./

RUN mkdir -p /app/uploads && chown -R node:node /app

USER node

EXPOSE 3000

CMD ["npx", "tsx", "src/server.ts"]