# API de démonstration (cookies) — aucune dépendance externe, uniquement
# le module natif node:http, pour un build Docker instantané.
FROM node:20-alpine
WORKDIR /app
COPY server.js .
EXPOSE 3000
CMD ["node", "server.js"]
