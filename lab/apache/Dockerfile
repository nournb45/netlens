# Image Apache du laboratoire NetLens, basée sur l'image officielle httpd.
# ARG INSTANCE_NAME permet de distinguer apache1/apache2 dans les en-têtes
# de réponse (utile pour observer le load balancing de Nginx en direct).
FROM httpd:2.4

ARG INSTANCE_NAME=apache1
ENV INSTANCE_NAME=${INSTANCE_NAME}

# Configuration principale (active les modules nécessaires : en-têtes,
# expiration/cache, authentification Basic, réécriture d'URL).
COPY httpd.conf /usr/local/apache2/conf/httpd.conf

# VirtualHost de démonstration + zone protégée + en-têtes de cache.
COPY vhost.conf.template /tmp/vhost.conf.template
RUN sed "s/__INSTANCE_NAME__/${INSTANCE_NAME}/g" /tmp/vhost.conf.template \
      > /usr/local/apache2/conf/extra/netlens-vhost.conf

# Compte de démonstration pour la zone protégée : utilisateur "etudiant",
# mot de passe "netlens" (généré avec htpasswd, module authn_file).
COPY .htpasswd /usr/local/apache2/conf/.htpasswd

# Pages d'erreur personnalisées (404, 403) servies par Apache lui-même.
COPY errors /usr/local/apache2/htdocs/errors

EXPOSE 80
