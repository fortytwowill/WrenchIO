import { zName, zLong, zShort, complete } from "../lib/inputs.ts";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, ownUser, role } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { PermissionEntity, RoleCode, RoleType } from "../lib/enums.ts";
import { conflict, forbidden, notFound } from "../lib/errors.ts";
import { listName, PERMISSION_KINDS, type PermissionLists, writePermissions } from "../lib/role-permissions.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { assertRoleWithinReach, findRoles, roleDtos } from "../services/roles.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

router.get("/roles", async (_req, res) => {
  const me = actor();
  const isClient = me.role.type === "ROLE_CLIENT";
  if (isClient) assertCan("view", "SETTINGS");
  res.json(await roleDtos(await findRoles(isClient ? me.companySettings.id : null)));
});

router.get("/roles/:id", async (req, res) => {
  const [found] = await db.select().from(role).where(eq(role.id, intParam(req)));
  if (!found) throw notFound();
  assertCan("view", "SETTINGS");
  if (found.companySettingsId !== null && found.companySettingsId !== actor().companySettings.id) throw forbidden();
  res.json((await roleDtos([found]))[0]);
});

const list = z
  .array(z.enum(PermissionEntity))
  .nullish()
  .transform((entities) => entities ?? []);
const roleBody = z.object({
  name: zName,
  description: zLong,
  externalId: zShort,
  createPermissions: list,
  viewPermissions: list,
  viewOtherPermissions: list,
  editOtherPermissions: list,
  deleteOtherPermissions: list,
});

/** The lists the body names. Nobody hands out a permission they do not hold. */
function grantable(input: Partial<z.infer<typeof roleBody>>): Partial<PermissionLists> {
  const own = actor().role;
  const lists: Partial<PermissionLists> = {};
  for (const kind of PERMISSION_KINDS) {
    const wanted = input[listName(kind)];
    if (wanted?.some((p) => !own[kind].has(p))) throw forbidden("accounts.cannotGrant");
    lists[kind] = wanted;
  }
  return lists;
}

const columns = (input: Partial<z.infer<typeof roleBody>>) => ({
  name: cleanText(input.name),
  description: cleanText(input.description),
  externalId: input.externalId,
});

router.post("/roles", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = body(req, roleBody);
  const lists = grantable(input);
  const made = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(role)
      .values({
        ...complete(columns(input)),
        paid: true,
        code: RoleCode.indexOf("USER_CREATED"),
        roleType: RoleType.indexOf("ROLE_CLIENT"),
        companySettingsId: actor().companySettings.id,
      })
      .returning();
    await writePermissions(tx, row!.id, lists);
    return row!;
  });
  res.json((await roleDtos([made]))[0]);
});

/** A role of the actor's company that can do no more than theirs; the shared ones cannot be changed. */
async function ownRole(id: number) {
  const [found] = await db.select().from(role).where(eq(role.id, id));
  if (!found) throw notFound("accounts.roleNotFound");
  if (found.companySettingsId !== actor().companySettings.id) throw forbidden();
  await assertRoleWithinReach(found.id);
  return found;
}

router.patch("/roles/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await ownRole(intParam(req));
  const input = patchBody(req, roleBody);
  const lists = grantable(input);
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx.update(role).set({ id: found.id, ...columns(input) }).where(eq(role.id, found.id)).returning();
    await writePermissions(tx, found.id, lists);
    return row!;
  });
  res.json((await roleDtos([updated]))[0]);
});

router.delete("/roles/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await ownRole(intParam(req));
  await db.transaction(async (tx) => {
    // The foreign key from people to roles cascades, so deleting a role in use would delete everyone
    // who holds it. The lock keeps anyone from being given the role between the check and the delete.
    await tx.select({ id: role.id }).from(role).where(eq(role.id, found.id)).for("update");
    const [holder] = await tx.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.roleId, found.id)).limit(1);
    if (holder) throw conflict("accounts.roleInUse");
    await tx.delete(role).where(eq(role.id, found.id));
  });
  res.json(ok("Deleted successfully"));
});
