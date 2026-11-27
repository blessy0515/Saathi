# Saathi is a static web app: a small nginx server is all it needs. No API keys, no .env.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html style.css favicon.svg /usr/share/nginx/html/
COPY js /usr/share/nginx/html/js
COPY samples /usr/share/nginx/html/samples
EXPOSE 3000
