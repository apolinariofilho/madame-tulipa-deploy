FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production WEB_HOST=0.0.0.0
EXPOSE 3000
CMD ["sh","-c","npm run migrate && if [ -n \"$ADMIN_EMAIL\" ] && [ -n \"$ADMIN_PASSWORD\" ]; then npm run admin -- \"$ADMIN_EMAIL\" \"Administrador\"; fi; npm run start:production"]
