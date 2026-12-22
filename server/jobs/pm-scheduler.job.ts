/** Every minute: preventive maintenance work orders and their reminders. */
import { runSchedules } from "../services/schedules.ts";
import type { Job } from "./queue.ts";

export default { name: "pm-scheduler", cron: "* * * * *", handler: () => runSchedules() } satisfies Job;
