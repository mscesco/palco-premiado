# Site estático do Palco Premiado. Só as telas e seus arquivos entram na imagem
# (Apps Script, testes, README e .git ficam de fora).
FROM nginx:1.27-alpine
COPY index.html telao.html /usr/share/nginx/html/
COPY css /usr/share/nginx/html/css
COPY js /usr/share/nginx/html/js
COPY assets /usr/share/nginx/html/assets
