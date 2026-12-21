FROM node:22-bookworm-slim AS ui
WORKDIR /app
ENV GENERATE_SOURCEMAP=false
COPY frontend/package*.json ./frontend/
COPY dashboard/package*.json ./dashboard/
RUN cd frontend && npm ci && cd ../dashboard && npm ci
COPY frontend/ ./frontend/
COPY dashboard/ ./dashboard/
RUN cd frontend && PUBLIC_URL=/ npm run build && cd ../dashboard && PUBLIC_URL=/dashboard npm run build

COPY scripts/check-assets.cjs ./scripts/
RUN node scripts/check-assets.cjs

FROM node:22-bookworm-slim
WORKDIR /app/backend
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv ca-certificates build-essential python3-dev && python3 -m venv /opt/market && rm -rf /var/lib/apt/lists/*
COPY backend/python/requirements.txt ./python/
RUN /opt/market/bin/pip install --no-cache-dir -r python/requirements.txt
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/index.js backend/production.cjs ./
COPY backend/accounts/ ./accounts/
COPY backend/routes/ ./routes/
COPY backend/services/ ./services/
COPY backend/python/ ./python/
COPY --from=ui /app/frontend/build /app/frontend/build
COPY --from=ui /app/dashboard/build /app/dashboard/build
ENV NODE_ENV=production PORT=8080 PYTHON_EXECUTABLE=/opt/market/bin/python
USER node
EXPOSE 8080
CMD ["node","index.js"]
