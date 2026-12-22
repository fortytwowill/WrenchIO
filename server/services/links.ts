/** Many-to-many join tables and the mini DTOs reached through them. */
import { and, asc, eq, exists, getTableColumns, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, file, ownUser, team, tTeamUserAssociations, type Tx } from "../db/index.ts";
import { byIds, teamMini, userMini, type UserMini } from "../lib/dto.ts";

/** One direction of a join table: the column holding the owner and the column holding the ref. */
export interface Link {
  table: PgTable;
  owner: string;
  ref: string;
}

function column(link: Link, key: string): PgColumn {
  return getTableColumns(link.table)[key]!;
}

/** A search name that lives in a join table. */
export function joined(link: Link, ownerId: PgColumn) {
  return {
    column: column(link, link.ref),
    exists: (condition: SQL) =>
      exists(
        db
          .select({ x: sql`1` })
          .from(link.table)
          .where(and(eq(column(link, link.owner), ownerId), condition)),
      ),
  };
}

/** Ref ids per owner id. */
export async function linked(link: Link, ownerIds: number[], tx: Tx | typeof db = db): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (!ownerIds.length) return out;
  const rows = await tx
    .select({ owner: column(link, link.owner), ref: column(link, link.ref) })
    .from(link.table)
    .where(inArray(column(link, link.owner), ownerIds))
    .orderBy(asc(column(link, link.ref)));
  for (const row of rows) {
    const list = out.get(row.owner as number) ?? [];
    list.push(row.ref as number);
    out.set(row.owner as number, list);
  }
  return out;
}

/** Replaces the refs of one owner. */
export async function setLinks(link: Link, ownerId: number, refs: number[], tx: Tx | typeof db): Promise<void> {
  await tx.delete(link.table).where(eq(column(link, link.owner), ownerId));
  const ids = [...new Set(refs)];
  if (ids.length) await tx.insert(link.table).values(ids.map((id) => ({ [link.owner]: ownerId, [link.ref]: id })));
}

export async function userMinis(ids: (number | null | undefined)[]): Promise<Map<number, UserMini>> {
  const users = await byIds(ownUser, ids);
  const images = await byIds(file, [...users.values()].map((u) => u.imageId));
  return new Map([...users].map(([id, u]) => [id, userMini(u, images.get(u.imageId ?? 0))!]));
}

export const teamUsers: Link = { table: tTeamUserAssociations, owner: "idTeam", ref: "idUser" };

export async function teamMinis(ids: number[]) {
  const teams = await byIds(team, ids);
  const members = await linked(teamUsers, [...teams.keys()]);
  const users = await userMinis([...members.values()].flat());
  return new Map(
    [...teams].map(([id, t]) => {
      const userIds = members.get(id) ?? [];
      return [id, { ...teamMini(t, userIds.map((u) => users.get(u)!))!, userIds }];
    }),
  );
}

/** Looks up each id, skipping rows that no longer exist. */
export const pick = <T>(map: Map<number, T>, ids: number[] | undefined): T[] =>
  (ids ?? []).flatMap((id) => {
    const found = map.get(id);
    return found ? [found] : [];
  });
