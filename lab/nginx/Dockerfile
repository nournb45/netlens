# Image Nginx du laboratoire NetLens : site statique + reverse proxy avec
# cache devant les deux instances Apache (load balancing + rate limiting).
FROM nginx:1.27

COPY nginx.conf /etc/nginx/nginx.conf
COPY conf.d/ /etc/nginx/conf.d/

# Répertoire du cache de Nginx (proxy_cache) — créé explicitement pour que
# l'utilisateur nginx (non-root) ait les droits d'écriture dessus.
RUN mkdir -p /var/cache/nginx/netlens_cache && chown -R nginx:nginx /var/cache/nginx

EXPOSE 80
