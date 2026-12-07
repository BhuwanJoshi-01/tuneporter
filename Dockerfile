FROM node:26-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg python3 python3-pip \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m pip install --break-system-packages --no-cache-dir --upgrade 'yt-dlp>=2026.8.19' \
    && corepack enable

WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build:shared

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data
ENV HOST=0.0.0.0

VOLUME ["/app/data"]
EXPOSE 3000

CMD ["pnpm", "--filter", "@tuneporter/api", "start"]
