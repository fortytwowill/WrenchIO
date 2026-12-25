import { and, asc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, ownUser, role, shiftConfiguration, shiftConfigurationDays, shiftConfigurationExceptions } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { byIds } from "../lib/dto.ts";
import { RoleCode } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { inCompany } from "../lib/tenant.ts";
import { assertRoleWithinReach } from "../services/roles.ts";
import { shiftDtos } from "../services/users.ts";

export const router = Router();

router.get("/shift-configurations/users", requireClient, async (req, res) => {
  assertCan("view", "WORK_ORDERS");
  assertCan("view", "PEOPLE_AND_TEAMS");
  const wanted = [req.query.userIds]
    .flat()
    .flatMap((v) => (typeof v === "string" ? v.split(",") : []))
    .map(Number)
    .filter(Number.isSafeInteger);
  let people = await db
    .select()
    .from(ownUser)
    .where(and(inCompany(ownUser), wanted.length ? inArray(ownUser.id, wanted) : undefined))
    .orderBy(asc(ownUser.id));
  if (!wanted.length) {
    // Without a list: the enabled people who do work.
    const roles = await byIds(role, people.map((u) => u.roleId));
    const excluded = [RoleCode.indexOf("REQUESTER"), RoleCode.indexOf("VIEW_ONLY")];
    people = people.filter((u) => u.enabled && !excluded.includes(roles.get(u.roleId)!.code!));
  }
  const shifts = await shiftDtos(people.map((u) => u.shiftConfigurationId));
  res.json(
    people.map((u) => ({
      userId: u.id,
      fullName: `${u.firstName} ${u.lastName}`,
      shiftConfiguration: shifts.get(u.shiftConfigurationId!) ?? null,
    })),
  );
});

const minutes = z.number().int().min(0).max(24 * 60);
const shiftBody = z.object({
  days: z
    .array(
      z.object({
        dayOfWeek: z.enum(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]),
        availabilityMinutes: minutes,
        enabled: z.boolean().default(true),
      }),
    )
    .nullish(),
  exceptions: z
    .array(z.object({ exceptionDate: z.iso.date(), availabilityMinutes: minutes, enabled: z.boolean().default(true) }))
    .nullish(),
  enabled: z.boolean().default(false),
});

router.patch("/shift-configurations/user/:userId", requireClient, async (req, res) => {
  const [person] = await db.select().from(ownUser).where(eq(ownUser.id, intParam(req, "userId")));
  if (!person) throw notFound("accounts.userNotFound");
  assertCan("editOther", "PEOPLE_AND_TEAMS");
  const [own] = await db.select({ id: ownUser.id }).from(ownUser).where(and(eq(ownUser.id, person.id), inCompany(ownUser)));
  if (!own) throw forbidden();
  if (person.id !== actor().id) await assertRoleWithinReach(person.roleId);
  const input = body(req, shiftBody);
  const shiftId = await db.transaction(async (tx) => {
    let id = person.shiftConfigurationId;
    if (id === null) {
      const [made] = await tx
        .insert(shiftConfiguration)
        .values({ ...createdByActor(), enabled: input.enabled })
        .returning({ id: shiftConfiguration.id });
      id = made!.id;
      await tx.update(ownUser).set({ shiftConfigurationId: id }).where(eq(ownUser.id, person.id));
    } else {
      await tx.update(shiftConfiguration).set({ ...updatedByActor(), enabled: input.enabled }).where(eq(shiftConfiguration.id, id));
    }
    const shiftConfigurationId = id;
    await tx.delete(shiftConfigurationDays).where(eq(shiftConfigurationDays.shiftConfigurationId, id));
    await tx.delete(shiftConfigurationExceptions).where(eq(shiftConfigurationExceptions.shiftConfigurationId, id));
    if (input.days?.length) await tx.insert(shiftConfigurationDays).values(input.days.map((d) => ({ ...d, shiftConfigurationId })));
    if (input.exceptions?.length) {
      await tx.insert(shiftConfigurationExceptions).values(input.exceptions.map((e) => ({ ...e, shiftConfigurationId })));
    }
    return id;
  });
  res.json((await shiftDtos([shiftId])).get(shiftId));
});
