import { and, eq, sql } from "drizzle-orm";
import { currency, db, ownUser } from "../db/index.ts";
import { hashPassword } from "../auth/password.ts";
import { createCompany } from "./company.ts";
import { defaultRole } from "./roles.ts";
import { cleanText } from "./sanitize.ts";
import { insertPerson } from "./signup.ts";

/** Java refused to open a second organisation for a domain that already signs in with SSO. */
export async function domainUsesSso(email: string): Promise<boolean> {
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  const [found] = await db
    .select({ id: ownUser.id })
    .from(ownUser)
    .where(and(eq(ownUser.createdViaSso, true), eq(sql`split_part(lower(${ownUser.email}), '@', 2)`, domain)))
    .limit(1);
  return !!found;
}

/** A first SSO sign-in with an unknown address opens a new organisation owned by that person. */
export async function provisionSsoPerson(identity: { id: string; email: string; name: string }, provider: string): Promise<void> {
  const email = identity.email.toLowerCase();
  const [first = "", ...rest] = identity.name.trim().split(/\s+/);
  const passwordHash = await hashPassword(crypto.randomUUID());
  await db.transaction(async (tx) => {
    const [dollar] = await tx.select({ id: currency.id }).from(currency).where(eq(currency.code, "$"));
    const { companyId } = await createCompany(tx, {
      name: cleanText(`Organization ${email.slice(email.lastIndexOf("@") + 1)}`),
      employeesCount: 10,
      currencyId: dollar?.id,
    });
    const role = await defaultRole("ADMIN", tx);
    await insertPerson(tx, {
      authUserId: identity.id,
      email,
      firstName: cleanText(first) || email.split("@")[0]!,
      lastName: cleanText(rest.join(" ")),
      password: passwordHash,
      companyId,
      roleId: role!.id,
      ownsCompany: true,
      enabled: true,
      enabledInSubscription: true,
      createdViaSso: true,
      ssoProvider: provider,
    });
  });
}
