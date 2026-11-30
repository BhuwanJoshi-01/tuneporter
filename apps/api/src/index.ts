import { createApp } from "./app.js";
import { config } from "./config.js";

const app = await createApp();
await app.listen({ host: config.host, port: config.port });
console.log(`tuneporter api listening on http://${config.host}:${config.port}`);
