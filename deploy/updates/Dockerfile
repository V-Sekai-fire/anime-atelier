# The feed serves the files the packer wrote, so the image carries the server
# and the release directory. The smallest instance has 256 MB of memory, which
# is why the artifacts are copied in rather than fetched at start.
FROM node:24-slim
WORKDIR /app
COPY deploy/updates/server.mjs ./server.mjs
COPY out/ ./out/
ENV PORT=8080 HOST=0.0.0.0
USER node
EXPOSE 8080
CMD ["node","server.mjs"]
