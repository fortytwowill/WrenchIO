import { and, eq } from "drizzle-orm";
import { assertRuntimeRole, db, ownUser, role, webhookEndpoint } from "./db/index.ts";
import { asSystem } from "./db/scope.ts";
import { credentialHash, setPassword } from "./auth/credentials.ts";
import { hashPassword, verifyPassword } from "./auth/password.ts";
import { config } from "./config.ts";
import { RoleCode, RoleType } from "./lib/enums.ts";
import { isSealed, seal } from "./lib/secret-seal.ts";
import { createCompany } from "./services/company.ts";
import { syncDefaultRoles } from "./services/roles.ts";
import { issueInvitation, signUp } from "./services/signup.ts";

/** Upstream shipped this password for every installation. It must never stay in use. */
const PUBLIC_DEFAULT_PASSWORD = "pls_change_me";
const SUPER_ADMIN_EMAIL = "superadmin@test.com";
const MIN_SUPER_ADMIN_PASSWORD_LENGTH = 12;

/** SUPER_ADMIN_PASSWORD when set, otherwise one nobody knows. */
function superAdminPassword(): string {
  const configured = config.SUPER_ADMIN_PASSWORD;
  if (!configured) return crypto.randomUUID();
  // Java's BCrypt limit of 72 bytes is kept so one setting works for both.
  if (
    configured.length < MIN_SUPER_ADMIN_PASSWORD_LENGTH ||
    Buffer.byteLength(configured, "utf8") > 72 ||
    configured === PUBLIC_DEFAULT_PASSWORD
  ) {
    throw new Error(
      `SUPER_ADMIN_PASSWORD must be at least ${MIN_SUPER_ADMIN_PASSWORD_LENGTH} characters, at most 72 bytes, and not the public default`,
    );
  }
  return configured;
}

async function superAdminRole() {
  const [found] = await db
    .select()
    .from(role)
    .where(and(eq(role.code, RoleCode.indexOf("ADMIN")), eq(role.roleType, RoleType.indexOf("ROLE_SUPER_ADMIN"))));
  if (found) return found;
  return db.transaction(async (tx) => {
    const { companySettingsId } = await createCompany(tx, { name: null, employeesCount: 0 });
    const [made] = await tx
      .insert(role)
      .values({
        name: "Super admin",
        companySettingsId,
        code: RoleCode.indexOf("ADMIN"),
        roleType: RoleType.indexOf("ROLE_SUPER_ADMIN"),
        paid: false,
      })
      .returning();
    return made!;
  });
}

async function initializeSuperAdmin(): Promise<void> {
  const superRole = await superAdminRole();
  const admins = await db.select().from(ownUser).where(eq(ownUser.roleId, superRole.id));
  if (!admins.length) {
    const password = superAdminPassword();
    await signUp(
      {
        email: SUPER_ADMIN_EMAIL,
        password,
        firstName: "Super",
        lastName: "Admin",
        phone: "",
        role: { id: superRole.id },
        invitationToken: await issueInvitation(SUPER_ADMIN_EMAIL, superRole.id),
        language: "EN",
      },
      "en-CA",
      // The rules above apply to this password, not the sign-up policy.
      { skipPasswordPolicy: true },
    );
    return;
  }
  for (const admin of admins) {
    if (admin.email.toLowerCase() !== SUPER_ADMIN_EMAIL) continue;
    // Read first, so a public default is refused even when it already matches.
    const next = superAdminPassword();
    const held = admin.authUserId ? await credentialHash(admin.authUserId) : undefined;
    const upToDate = config.SUPER_ADMIN_PASSWORD
      ? !!held && (await verifyPassword(next, held))
      : !(held && (await verifyPassword(PUBLIC_DEFAULT_PASSWORD, held)));
    if (upToDate) continue;
    await setPassword(admin, await hashPassword(next));
    console.warn(
      config.SUPER_ADMIN_PASSWORD
        ? "Super admin password set from SUPER_ADMIN_PASSWORD"
        : "Replaced the public default super admin password. Set SUPER_ADMIN_PASSWORD to choose one.",
    );
  }
}

/** Webhook secrets saved before they were sealed. */
async function sealWebhookSecrets(): Promise<void> {
  const rows = await db.select({ id: webhookEndpoint.id, secret: webhookEndpoint.secret }).from(webhookEndpoint);
  for (const { id, secret } of rows) {
    if (isSealed(secret)) continue;
    // Matching the old value leaves a secret rotated in the meantime alone.
    await db
      .update(webhookEndpoint)
      .set({ secret: seal(secret) })
      .where(and(eq(webhookEndpoint.id, id), eq(webhookEndpoint.secret, secret)));
  }
}

/** Data the application needs before it serves requests (Java's ApplicationInitializer). */
export async function initialize(): Promise<void> {
  // A superuser login would ignore row-level security, so refuse to serve with one.
  await assertRuntimeRole();
  await asSystem(async () => {
    await initializeSuperAdmin();
    await syncDefaultRoles();
    await sealWebhookSecrets();
  });
}
