import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { sql } from "./db/index.ts";
import { boss, startJobs } from "./jobs/queue.ts";
import { initialize } from "./startup.ts";

await initialize();
await startJobs();
const app = await createApp();
const server = app.listen(config.PORT, () => console.log(`WrenchIO API on :${config.PORT}`));

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => void boss.stop().then(() => sql.end()).then(() => process.exit(0)));
  });
}
