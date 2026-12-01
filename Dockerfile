FROM node:24-alpine AS build
WORKDIR /src
COPY build-pages.mjs ./
COPY dist/ ./dist/
RUN node build-pages.mjs /output

FROM nginx:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /output/ /usr/share/nginx/html/
EXPOSE 80
