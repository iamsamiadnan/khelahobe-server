FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# A new named volume copies this owner, so the node user can write to it
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 5000
CMD ["node", "dist/index.js"]
