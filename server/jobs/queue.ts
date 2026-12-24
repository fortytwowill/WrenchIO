/**
 * Background jobs on pg-boss (a queue kept in PostgreSQL). Each `server/jobs/<name>.job.ts`
 * default-exports a `Job`; all are registered at start.
 */
import { PgBoss } from "pg-boss";
import { config } from "../config.ts";
import { reportError, withoutQueryValues } from "../lib/sentry.ts";

export interface Job<T extends object = object> {
  name: string;
  /** Cron expression (UTC) for recurring jobs. */
  cron?: string;
  handler: (data: T) => Promise<void>;
}

export const boss = new PgBoss({ connectionString: config.DATABASE_URL });
boss.on("error", (error) => {
  console.error(withoutQueryValues(error));
  reportError(error);
});

export async function startJobs(): Promise<void> {
  await boss.start();
  const dir = new URL(".", import.meta.url).pathname;
  for (const file of new Bun.Glob("*.job.ts").scanSync(dir)) {
    if (file.startsWith(".")) continue;
    const job = ((await import(/* @vite-ignore */ `./${file}`)) as { default: Job }).default;
    await boss.createQueue(job.name);
    await boss.work(job.name, async (batch) => {
      for (const item of batch) await job.handler(item.data as object);
    });
    if (job.cron) await boss.schedule(job.name, job.cron);
  }
}

/** Puts one job on a queue. `singletonKey` stops duplicates of the same pending work. */
export async function enqueue(name: string, data: object, options?: { startAfter?: Date; singletonKey?: string }): Promise<void> {
  await boss.send(name, data, { retryLimit: 3, retryDelay: 60, retryBackoff: true, ...options });
}
