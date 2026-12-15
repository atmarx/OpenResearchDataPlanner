# Multi-stage build: Node builds, Caddy serves

# Stage 1: Build
FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies first (layer caching)
COPY package*.json ./
RUN npm ci

# Copy source: the base config/ and every layer in layers/
COPY . .

# Which school layer to build with (layers/<name>/).  Unset: the .ordp-layer
# file at the repo root, else "northwinds" (the demo).  See
# docs/ADMIN-GUIDE/LAYERS.md.
ARG ORDP_LAYER=

# Build config and app
RUN ORDP_LAYER="$ORDP_LAYER" npm run build:config && npm run build

# Stage 2: Serve
FROM caddy:2-alpine

# Copy built static files
COPY --from=builder /app/dist /srv

# Copy Caddyfile
COPY Caddyfile /etc/caddy/Caddyfile

EXPOSE 3000

# Caddy runs as PID 1
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile"]
