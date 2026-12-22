import { config } from "../config.ts";
import { syncLdapUsers } from "../services/ldap.ts";
import type { Job } from "./queue.ts";

export default { name: "ldap-sync", cron: config.LDAP_SYNC_CRON, handler: syncLdapUsers } satisfies Job;
