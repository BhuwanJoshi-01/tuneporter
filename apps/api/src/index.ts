import { createApp } from "./app.js";
import { config } from "./config.js";

const app = await createApp();
await app.listen({ host: config.host, port: config.port });
console.log(`tuneporter api listening on http://${config.host}:${config.port}`);
if (config.publicDemo) {
  console.warn(
    `PUBLIC_DEMO=1 · caps: ${config.maxPlaylistSize} tracks/job, ${config.rateLimitPerMinute} req/min, ` +
      `${config.trackConcurrency} download worker, files expire in ${Math.round(config.fileTtlMs / 60_000)} min`,
  );
}
