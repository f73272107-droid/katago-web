FROM node:20-alpine
ENV NODE_ENV=production PORT=4173
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY scripts ./scripts
COPY index.html style.css ./
USER node
EXPOSE 4173
CMD ["node", "scripts/serve.js"]
