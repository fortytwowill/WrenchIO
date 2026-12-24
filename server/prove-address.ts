/**
 * `bun run auth:prove <email>`: marks one account's address as proven, so single sign-on can join it
 * where no password reset mail can be sent. Run it only when you know the account is its owner's: the
 * account keeps its password.
 */
import { proveAddress } from "./auth/credentials.ts";
import { sql } from "./db/index.ts";
import { asSystem } from "./db/scope.ts";

const email = process.argv[2] ?? "";
const result = email === "" ? "usage" : await asSystem(() => proveAddress(email));
console.log(
  {
    proven: `Proven: ${email}`,
    usage: "Usage: bun run auth:prove <email>",
    unknown: `No account for ${email}`,
    "provider-only": `Unchanged: ${email} has no password and signs in only through the provider, which proving it would end.`,
  }[result],
);
if (result !== "proven") process.exitCode = 1;
await sql.end();
