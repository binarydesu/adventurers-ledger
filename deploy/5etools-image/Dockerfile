# syntax=docker/dockerfile:1
# A 5etools site with Adventurer's Ledger as a page. It takes the image of your 5etools site and adds the files of the zip
# of the static edition, the menu entry and the files for use without a connection. How to build it: docs/static/README.md.
# The image has the content of 5etools: keep it private, never push it to a public registry.
ARG SITE_IMAGE
ARG SITE_DIR=/var/www/localhost/htdocs

FROM ${SITE_IMAGE} AS site

FROM node:26-alpine AS change
ARG SITE_DIR
COPY *.zip /tmp/zips/
COPY add-to-site.mjs /opt/
RUN --mount=type=bind,from=site,source=${SITE_DIR},target=/site \
    set -- /tmp/zips/*.zip \
 && { [ $# = 1 ] || { echo "Put exactly one zip of the Ledger into this folder. There are $#." >&2; exit 1; }; } \
 && unzip -q "$1" -d /tmp/ledger \
 && node /opt/add-to-site.mjs /site /tmp/ledger /out

FROM site
ARG SITE_DIR
COPY --from=change /out/ ${SITE_DIR}/
