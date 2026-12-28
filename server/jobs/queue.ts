/**
 * Background jobs on pg-boss (a queue kept in PostgreSQL). Each `server/jobs/<name>.job.ts`
 * default-exports a `Job`; all are registered at start.
 */
import { PgBoss, type WorkOptions } from "pg-boss";
import { config } from "../config.ts";
import { asSystem } from "../db/scope.ts";
import { logFailure } from "../lib/sentry.ts";

export interface Job<T extends object = object> {
  name: string;
  /** Cron expression (UTC) for recurring jobs. */
  cron?: string;
  /** How many run at once; one by one when left out. */
  work?: Pick<WorkOptions, "localConcurrency" | "localGroupConcurrency">;
  handler: (data: T) => Promise<void>;
}

// The migrate command installs the queue's schema as the owner; the app login cannot create it.
export const boss = new PgBoss({ connectionString: config.DATABASE_URL, migrate: false, createSchema: false });
boss.on("error", (error) => logFailure(error));

/** Runs the queued jobs of one kind in this process. */
export async function consume(job: Job): Promise<void> {
  await boss.work(job.name, job.work ?? {}, async (batch) => {
    // A job belongs to no signed-in person.
    for (const item of batch) await asSystem(() => job.handler(item.data as object));
  });
}

export async function startJobs(): Promise<void> {
  await boss.start();
  const dir = new URL(".", import.meta.url).pathname;
  for (const file of new Bun.Glob("*.job.ts").scanSync(dir)) {
    const job = ((await import(/* @vite-ignore */ `./${file}`)) as { default: Job }).default;
    await boss.createQueue(job.name);
    await consume(job);
    if (job.cron) await boss.schedule(job.name, job.cron);
  }
}

/** `companyId` is whose job it is, for `localGroupConcurrency`. */
export async function enqueue(name: string, data: object, companyId: number): Promise<void> {
  await boss.send(name, data, { retryLimit: 3, retryDelay: 60, retryBackoff: true, group: { id: String(companyId) } });
}
