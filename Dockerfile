# Étape 1 : build de l'interface web/iPhone (même origine que l'API).
FROM node:24-bookworm-slim AS web-build

WORKDIR /build

COPY package.json package-lock.json ./
COPY scripts/patch-admob-no-banner.mjs ./scripts/patch-admob-no-banner.mjs
RUN npm ci --no-audit --no-fund

COPY index.html tsconfig.json vite.config.ts capacitor.config.ts ./
COPY public ./public
COPY src ./src

# Aucun secret dans les assets web. L'identifiant AdSense est public et sert
# à la vérification du site ; la diffusion web reste désactivée tant que
# l'examen AdSense, les réglages console et le consentement ne sont pas prêts.
ENV VITE_WEB_SAME_ORIGIN_API=1 \
    VITE_API_BASE_URL= \
    VITE_ADMOB_MODE=test \
    VITE_ADMOB_APP_ID= \
    VITE_ADMOB_INTERSTITIAL_UNIT_ID= \
    VITE_ADMOB_REWARDED_UNIT_ID= \
    VITE_ADSENSE_CLIENT_ID=ca-pub-8363203084836959 \
    VITE_WEB_ADS_ENABLED=0 \
    VITE_WEB_ADS_PROVIDER=none \
    VITE_WEB_REWARDED_ENABLED=0 \
    VITE_WEB_INTERSTITIAL_ENABLED=0 \
    VITE_PLAY_STORE_URL=
RUN npm run build

# Étape 2 : serveur API + application web statique, sans node_modules.
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DATABASE_PATH=/data/quandonpart.sqlite \
    TRUST_PROXY=fly \
    CORS_ORIGINS=https://localhost,capacitor://localhost \
    SEED_EXAMPLE=0

WORKDIR /app

COPY --chown=node:node server ./server
COPY --chown=node:node scripts/backup-sqlite.mjs scripts/restore-sqlite.mjs ./scripts/
COPY --from=web-build --chown=node:node /build/dist ./dist

# Sur Fly.io, le volume monté sur /data reçoit le propriétaire de l'image.
# En Docker Compose, le volume nommé est initialisé depuis ce dossier.
RUN mkdir -p /data /data/backups && chown -R node:node /app /data

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.mjs"]
