/**
 * `bun run auth:prove <email>`: marks one account's address as proven, so single sign-on can join it
 * where no password reset mail can be sent. Run it only when you know the account is its owner's: the
 * account keeps its password.
 */
import { proveAddress } from "./auth/credentials.ts";
import { sql } from "./db/index.ts";

const email = process.argv[2] ?? "";
const proven = email !== "" && (await proveAddress(email));
console.log(proven ? `Proven: ${email}` : email === "" ? "Usage: bun run auth:prove <email>" : `No account for ${email}`);
if (!proven) process.exitCode = 1;
await sql.end();
