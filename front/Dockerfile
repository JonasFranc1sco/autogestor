# Stage 1: Build
FROM node:22-alpine AS builder

WORKDIR /app

# Instalar pnpm (versão compatível com Node 22)
RUN corepack enable && corepack prepare pnpm@9 --activate

# Copiar dependências (ignora scripts como download do binário do Electron dentro do container web)
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --no-frozen-lockfile --ignore-scripts

# Copiar código
COPY . .

# Build
ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=$VITE_API_URL
RUN pnpm build:web

# Stage 2: Production
FROM nginxinc/nginx-unprivileged:alpine

# Copiar build
COPY --from=builder /app/dist /usr/share/nginx/html

# Copiar configuração do nginx
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
