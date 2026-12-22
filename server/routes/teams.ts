import { and, asc, eq, exists, inArray, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, file, ownUser, team, tTeamUserAssociations, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { byIds, userMini } from "../lib/dto.ts";
import { forbidden } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { notify } from "../lib/notifications.ts";
import { assertCan, assertCanDelete, assertCanEdit, can } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchPage } from "../lib/search.ts";
import { assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { ownScope } from "../services/inventory.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

type TeamRow = typeof team.$inferSelect;

async function memberLists(teamIds: number[]) {
  const links = teamIds.length
    ? await db.select().from(tTeamUserAssociations).where(inArray(tTeamUserAssociations.idTeam, teamIds))
    : [];
  const people = await byIds(ownUser, links.map((l) => l.idUser));
  const images = await byIds(file, [...people.values()].map((p) => p.imageId));
  return new Map(
    teamIds.map((id) => [
      id,
      links
        .filter((l) => l.idTeam === id)
        .map((l) => people.get(l.idUser)!)
        .sort((a, b) => a.id - b.id)
        .map((p) => userMini(p, images.get(p.imageId!))!),
    ]),
  );
}

async function showDtos(rows: TeamRow[]) {
  const members = await memberLists(rows.map((t) => t.id));
  return rows.map((t) => ({ id: t.id, name: t.name, description: t.description, users: members.get(t.id)! }));
}

const searchFields: SearchFields = {
  id: team.id,
  name: team.name,
  description: team.description,
  createdAt: team.createdAt,
  users: {
    column: tTeamUserAssociations.idUser,
    exists: (c) => exists(db.select({ x: sql`1` }).from(tTeamUserAssociations).where(and(eq(tTeamUserAssociations.idTeam, team.id), c))),
  },
};

router.post("/teams/search", async (req, res) => {
  const isClient = actor().role.type === "ROLE_CLIENT";
  if (isClient) assertCan("view", "PEOPLE_AND_TEAMS");
  const found = await searchPage(
    team,
    searchFields,
    body(req, searchCriteria),
    and(isClient ? inCompany(team) : undefined, ownScope("PEOPLE_AND_TEAMS", team.createdBy)),
  );
  const rows = await byIds(team, found.content);
  res.json({ ...found, content: await showDtos(found.content.map((id) => rows.get(id)!)) });
});

router.get("/teams/mini", requireClient, async (_req, res) => {
  const rows = await db.select().from(team).where(inCompany(team)).orderBy(asc(team.id));
  const members = await memberLists(rows.map((t) => t.id));
  res.json(rows.map((t) => ({ id: t.id, name: t.name, users: members.get(t.id)!, userIds: members.get(t.id)!.map((u) => u.id) })));
});

router.get("/teams/:id", async (req, res) => {
  const found = await findOwned(team, intParam(req));
  if (!can("view", "PEOPLE_AND_TEAMS") || (!can("viewOther", "PEOPLE_AND_TEAMS") && found.createdBy !== actor().id)) throw forbidden();
  res.json((await showDtos([found]))[0]);
});

const teamBody = z.object({
  name: z.string().trim().min(1),
  description: z.string().nullish(),
  users: z.array(z.object({ id: z.number().int() })).nullish(),
});

async function writeMembers(tx: Tx, teamId: number, userIds: number[]) {
  await tx.delete(tTeamUserAssociations).where(eq(tTeamUserAssociations.idTeam, teamId));
  if (userIds.length) await tx.insert(tTeamUserAssociations).values(userIds.map((idUser) => ({ idTeam: teamId, idUser })));
}

const tellNewMembers = (teamId: number, name: string, userIds: number[]) =>
  userIds.length ? notify({ userIds, type: "TEAM", resourceId: teamId, messageKey: "teamAdded", params: { name } }) : undefined;

router.post("/teams", requireClient, async (req, res) => {
  assertCan("create", "PEOPLE_AND_TEAMS");
  const input = body(req, teamBody);
  await assertRefs(ownUser, "users", input.users);
  const userIds = [...new Set((input.users ?? []).map((u) => u.id))];
  const made = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(team)
      .values({ ...createdByActor(), name: cleanText(input.name), description: cleanText(input.description), companyId: actor().companyId })
      .returning();
    await writeMembers(tx, row!.id, userIds);
    return row!;
  });
  await tellNewMembers(made.id, made.name, userIds);
  res.json((await showDtos([made]))[0]);
});

router.patch("/teams/:id", requireClient, async (req, res) => {
  const found = await findOwned(team, intParam(req));
  assertCanEdit("PEOPLE_AND_TEAMS", found.createdBy);
  const input = body(req, teamBody);
  await assertRefs(ownUser, "users", input.users);
  const userIds = [...new Set((input.users ?? []).map((u) => u.id))];
  const before = await db.select().from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idTeam, found.id));
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(team)
      .set({ ...updatedByActor(), name: cleanText(input.name), description: cleanText(input.description) ?? null })
      .where(eq(team.id, found.id))
      .returning();
    await writeMembers(tx, found.id, userIds);
    return row!;
  });
  await tellNewMembers(updated.id, updated.name, userIds.filter((id) => !before.some((l) => l.idUser === id)));
  res.json((await showDtos([updated]))[0]);
});

router.delete("/teams/:id", requireClient, async (req, res) => {
  const found = await findOwned(team, intParam(req));
  assertCanDelete("PEOPLE_AND_TEAMS", found.createdBy);
  await db.delete(team).where(eq(team.id, found.id));
  res.json(ok("Deleted successfully"));
});
