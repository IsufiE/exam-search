FROM node:24-slim
WORKDIR /app
ENV API_URL=http://backend:8000 NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build -- --webpack
CMD ["npm","start"]
