/** Locations: show DTOs, access rule and writes (Java LocationService + LocationMapper). */
import { and, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  customer,
  db,
  file,
  location,
  ownUser,
  tLocationCustomerAssociations,
  tLocationFileAssociations,
  tLocationTeamAssociations,
  tLocationUserAssociations,
  tLocationVendorAssociations,
  team,
  tTeamUserAssociations,
  vendor,
  type Tx,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, fileMini, fileThumbnail, locationMini, type LocationRow, userMinis, vendorMini, customerMini } from "../lib/dto.ts";
import { forbidden, HttpError } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { assertAttachable, assertPickable, assertRefs, findOwned } from "../lib/tenant.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { customFieldValuesByOwner, setCustomFieldValues } from "./custom-fields.ts";
import { linked, pick, setLinks, teamMinis, teamUsers, type Link } from "./links.ts";
import { cleanText } from "./sanitize.ts";
import { companyLock, lockTreeToDelete, refuseCycle } from "./hierarchy.ts";
import { zShort, zNumber, zRef, zRefs, zCustomValues, zName, complete } from "../lib/inputs.ts";

export const locationLinks = {
  workers: { table: tLocationUserAssociations, owner: "idLocation", ref: "idUser" },
  teams: { table: tLocationTeamAssociations, owner: "idLocation", ref: "idTeam" },
  vendors: { table: tLocationVendorAssociations, owner: "idLocation", ref: "idVendor" },
  customers: { table: tLocationCustomerAssociations, owner: "idLocation", ref: "idCustomer" },
  files: { table: tLocationFileAssociations, owner: "idLocation", ref: "idFile" },
} satisfies Record<string, Link>;

/** `LocationShowDTO` for many rows at once. `childFilter` limits which sub-locations set `hasChildren`. */
export async function locationShows(rows: LocationRow[], childFilter?: SQL) {
  const ids = rows.map((r) => r.id);
  const [workerIds, teamIds, vendorIds, customerIds, fileIds, custom, children] = await Promise.all([
    linked(locationLinks.workers, ids),
    linked(locationLinks.teams, ids),
    linked(locationLinks.vendors, ids),
    linked(locationLinks.customers, ids),
    linked(locationLinks.files, ids),
    customFieldValuesByOwner("locationId", ids),
    ids.length
      ? db
          .selectDistinct({ id: location.parentLocationId })
          .from(location)
          .where(and(inArray(location.parentLocationId, ids), childFilter))
      : [],
  ]);
  const all = (map: Map<number, number[]>) => [...map.values()].flat();
  const [users, teams, vendors, customers, files, parents] = await Promise.all([
    userMinis(all(workerIds)),
    teamMinis(all(teamIds)),
    byIds(vendor, all(vendorIds)),
    byIds(customer, all(customerIds)),
    byIds(file, [...all(fileIds), ...rows.map((r) => r.imageId)]),
    byIds(location, rows.map((r) => r.parentLocationId)),
  ]);
  const withChildren = new Set(children.map((c) => c.id));

  return rows.map((row) => ({
    ...auditFields(row),
    name: row.name,
    address: row.address,
    longitude: row.longitude,
    latitude: row.latitude,
    hasChildren: withChildren.has(row.id),
    teams: pick(teams, teamIds.get(row.id)),
    parentLocation: locationMini(parents.get(row.parentLocationId ?? 0)),
    vendors: pick(vendors, vendorIds.get(row.id)).map(vendorMini),
    customers: pick(customers, customerIds.get(row.id)).map(customerMini),
    workers: pick(users, workerIds.get(row.id)),
    image: fileThumbnail(files.get(row.imageId ?? 0)),
    files: pick(files, fileIds.get(row.id)).map((f) => fileMini(f)!),
    customId: row.customId,
    customFieldValues: custom.get(row.id) ?? [],
  }));
}

export const locationShow = async (row: LocationRow) => (await locationShows([row]))[0]!;

/** Sub-locations the actor may view: only these set `hasChildren`. Platform administrators see all. */
function visibleChildLocations(): SQL | undefined {
  if (actor().role.type !== "ROLE_CLIENT") return undefined;
  return can("view", "LOCATIONS") ? visibleLocations() : sql`false`;
}

/** Locations as the actor may read them. */
export const locationReplies = (rows: LocationRow[]) => locationShows(rows, visibleChildLocations());
export const locationReply = async (row: LocationRow) => (await locationReplies([row]))[0]!;

/** Workers and team members (Java `Location.getUsers`). */
async function locationUserIds(id: number, tx: Tx | typeof db = db): Promise<number[]> {
  const [workers, teamIds] = await Promise.all([
    linked(locationLinks.workers, [id], tx),
    linked(locationLinks.teams, [id], tx),
  ]);
  const members = await linked(teamUsers, teamIds.get(id) ?? [], tx);
  return [...new Set([...[...members.values()].flat(), ...(workers.get(id) ?? [])])];
}

export async function locationViewable(row: LocationRow): Promise<boolean> {
  if (!can("view", "LOCATIONS")) return false;
  if (can("viewOther", "LOCATIONS") || row.createdBy === actor().id) return true;
  return (await locationUserIds(row.id)).includes(actor().id);
}

/** `locationViewable` for lists: own, worker, or a member of a team on it. */
export function visibleLocations(): SQL | undefined {
  if (!can("view", "LOCATIONS")) throw forbidden();
  if (can("viewOther", "LOCATIONS")) return undefined;
  const me = actor().id;
  const { idLocation: worked, idUser } = tLocationUserAssociations;
  const { idLocation: teamed, idTeam } = tLocationTeamAssociations;
  const myTeams = db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, me));
  return or(
    eq(location.createdBy, me),
    inArray(location.id, db.select({ id: worked }).from(tLocationUserAssociations).where(eq(idUser, me))),
    inArray(location.id, db.select({ id: teamed }).from(tLocationTeamAssociations).where(inArray(idTeam, myTeams))),
  );
}

export async function locationEditable(row: LocationRow): Promise<boolean> {
  if (can("editOther", "LOCATIONS")) return true;
  if (!can("view", "LOCATIONS")) return false;
  if (row.createdBy === actor().id) return true;
  return (await locationUserIds(row.id)).includes(actor().id);
}

export const locationInput = z.object({
  name: zName,
  address: zShort,
  longitude: zNumber,
  latitude: zNumber,
  parentLocation: zRef,
  image: zRef,
  workers: zRefs,
  teams: zRefs,
  vendors: zRefs,
  customers: zRefs,
  files: zRefs,
  customFields: zCustomValues,
});
export type LocationInput = z.infer<typeof locationInput>;

async function checkRefs(input: Partial<LocationInput>, current?: LocationRow): Promise<void> {
  await assertRefs(location, "parentLocation", input.parentLocation);
  await assertRefs(file, "image", input.image);
  await assertRefs(file, "files", input.files ?? []);
  await assertRefs(ownUser, "workers", input.workers ?? []);
  await assertRefs(team, "teams", input.teams ?? []);
  await assertRefs(vendor, "vendors", input.vendors ?? []);
  await assertRefs(customer, "customers", input.customers ?? []);
  const held = async (link: Link) => (current ? (await linked(link, [current.id])).get(current.id) : undefined);
  await assertAttachable([input.image, ...(input.files ?? [])], [current?.imageId, ...((await held(locationLinks.files)) ?? [])]);
  await assertPickable(vendor, input.vendors ?? [], await held(locationLinks.vendors));
  await assertPickable(customer, input.customers ?? [], await held(locationLinks.customers));
}

const columns = (input: Partial<LocationInput>) => ({
  name: cleanText(input.name),
  address: cleanText(input.address),
  longitude: input.longitude,
  latitude: input.latitude,
  parentLocationId: input.parentLocation,
  imageId: input.image,
});

async function saveRelations(id: number, input: Partial<LocationInput>, tx: Tx): Promise<void> {
  await setLinks(locationLinks.workers, id, input.workers, tx);
  await setLinks(locationLinks.teams, id, input.teams, tx);
  await setLinks(locationLinks.vendors, id, input.vendors, tx);
  await setLinks(locationLinks.customers, id, input.customers, tx);
  await setLinks(locationLinks.files, id, input.files, tx);
  await setCustomFieldValues("LOCATION", "locationId", id, input.customFields, tx);
}

async function notifyAssigned(userIds: number[], row: LocationRow): Promise<void> {
  if (!userIds.length) return;
  await notify({
    userIds,
    type: "LOCATION",
    resourceId: row.id,
    messageKey: "location_assigned",
    params: { name: row.name },
  });
}

export async function createLocation(input: LocationInput) {
  if (!can("create", "LOCATIONS")) throw forbidden();
  await checkRefs(input);
  const who = actor();
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(location)
      .values({
        ...complete(columns(input)),
        customId: await nextCustomId("location", who.companyId, tx),
        companyId: who.companyId,
        isDemo: false,
        ...createdByActor(),
      })
      .returning();
    await saveRelations(created!.id, input, tx);
    return created!;
  });
  const shown = await locationShow(row);
  await emitWebhook(who.companyId, "NEW_LOCATION", { locationId: row.id }, { serialize: shown });
  await notifyAssigned(await locationUserIds(row.id), row);
  return shown;
}

export async function patchLocation(id: number, input: Partial<LocationInput>) {
  const before = await findOwned(location, id);
  if (!(await locationEditable(before))) throw forbidden();
  if (input.parentLocation === id) throw new HttpError(406, "assets.parentSameLocation");
  await checkRefs(input, before);
  const usersBefore = await locationUserIds(id);
  const row = await db.transaction(async (tx) => {
    await companyLock(tx, before.companyId);
    const [updated] = await tx
      .update(location)
      .set({ ...columns(input), ...updatedByActor() })
      .where(eq(location.id, id))
      .returning();
    await saveRelations(id, input, tx);
    return updated!;
  }).catch(refuseCycle);
  await notifyAssigned(
    (await locationUserIds(id)).filter((u) => !usersBefore.includes(u)),
    row,
  );
  return locationReply(row);
}

export async function deleteLocation(id: number): Promise<void> {
  await findOwned(location, id);
  await db.transaction(async (tx) => {
    await lockTreeToDelete(tx, "LOCATIONS", id);
    await tx.delete(location).where(eq(location.id, id));
  });
}

export const listLocations = (where: SQL) => db.select().from(location).where(where).orderBy(asc(location.id));
