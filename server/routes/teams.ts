import { zName, zLong, zRefs } from "../lib/inputs.ts";
import { and, asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, ownUser, team } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { forbidden } from "../lib/errors.ts";
import { joined, linked, setLinks, teamMinis, teamUsers } from "../services/links.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { notify } from "../lib/notifications.ts";
import { assertCan, assertCanDelete, assertCanEdit, can } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchRows } from "../lib/search.ts";
import { assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { ownScope } from "../services/inventory.ts";
import { cleanText } from "../services/sanitize.ts";
import { forPickList } from "../services/users.ts";

export const router = Router();

type TeamRow = typeof team.$inferSelect;

async function showDtos(rows: TeamRow[]) {
  const minis = await teamMinis(rows.map((t) => t.id));
  return rows.map(({ id, name, description }) => ({ id, name, description, users: minis.get(id)!.users }));
}

const searchFields: SearchFields = {
  id: team.id,
  name: team.name,
  description: team.description,
  createdAt: team.createdAt,
  users: joined(teamUsers, team.id),
};

router.post("/teams/search", async (req, res) => {
  const isClient = actor().role.type === "ROLE_CLIENT";
  if (isClient) assertCan("view", "PEOPLE_AND_TEAMS");
  const scope = and(isClient ? inCompany(team) : undefined, ownScope("PEOPLE_AND_TEAMS", team.createdBy));
  res.json(await searchRows(team, searchFields, body(req, searchCriteria), scope, showDtos));
});

router.get("/teams/mini", requireClient, async (_req, res) => {
  const rows = await db.select({ id: team.id }).from(team).where(inCompany(team)).orderBy(asc(team.id));
  const teams = [...(await teamMinis(rows.map((t) => t.id))).values()];
  res.json(teams.map((t) => ({ ...t, users: t.users.map((u) => forPickList(u!)) })));
});

router.get("/teams/:id", async (req, res) => {
  const found = await findOwned(team, intParam(req));
  if (!can("view", "PEOPLE_AND_TEAMS") || (!can("viewOther", "PEOPLE_AND_TEAMS") && found.createdBy !== actor().id)) throw forbidden();
  res.json((await showDtos([found]))[0]);
});

const teamBody = z.object({ name: zName, description: zLong, users: zRefs });

const tellNewMembers = (teamId: number, name: string, userIds: number[]) =>
  notify({ userIds, type: "TEAM", resourceId: teamId, messageKey: "teamAdded", params: { name } });

router.post("/teams", requireClient, async (req, res) => {
  assertCan("create", "PEOPLE_AND_TEAMS");
  const input = body(req, teamBody);
  await assertRefs(ownUser, "users", input.users);
  const made = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(team)
      .values({ ...createdByActor(), name: cleanText(input.name), description: cleanText(input.description), companyId: actor().companyId })
      .returning();
    await setLinks(teamUsers, row!.id, input.users, tx);
    return row!;
  });
  await tellNewMembers(made.id, made.name, input.users);
  res.json((await showDtos([made]))[0]);
});

router.patch("/teams/:id", requireClient, async (req, res) => {
  const found = await findOwned(team, intParam(req));
  assertCanEdit("PEOPLE_AND_TEAMS", found.createdBy);
  const input = patchBody(req, teamBody);
  const before = (await linked(teamUsers, [found.id])).get(found.id) ?? [];
  // Members get at the team's work, so having created the team is not enough to choose them.
  if (input.users && !can("create", "PEOPLE_AND_TEAMS") && !can("editOther", "PEOPLE_AND_TEAMS")) {
    const [wanted, kept] = [new Set(input.users), new Set(before)];
    if (wanted.size !== kept.size || before.some((id) => !wanted.has(id))) throw forbidden();
    input.users = undefined;
  }
  await assertRefs(ownUser, "users", input.users ?? []);
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(team)
      .set({ ...updatedByActor(), name: cleanText(input.name), description: cleanText(input.description) })
      .where(eq(team.id, found.id))
      .returning();
    await setLinks(teamUsers, found.id, input.users, tx);
    return row!;
  });
  await tellNewMembers(updated.id, updated.name, (input.users ?? []).filter((id) => !before.includes(id)));
  res.json((await showDtos([updated]))[0]);
});

router.delete("/teams/:id", requireClient, async (req, res) => {
  const found = await findOwned(team, intParam(req));
  assertCanDelete("PEOPLE_AND_TEAMS", found.createdBy);
  await db.delete(team).where(eq(team.id, found.id));
  res.json(ok("Deleted successfully"));
});
