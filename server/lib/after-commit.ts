import { logFailure } from "./sentry.ts";

/** What may only happen once a change is committed: webhooks, notices, mail and workflow rules. */
export type AfterCommit = () => Promise<unknown>;

/** Runs them in order. The change is saved, so a failure is reported and never fails the request. */
export async function afterCommit(effects: AfterCommit[]): Promise<void> {
  for (const effect of effects) {
    try {
      await effect();
    } catch (error) {
      logFailure(error);
    }
  }
}
