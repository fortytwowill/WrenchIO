import { asc, eq, inArray, or } from "drizzle-orm";
import {
  company,
  db,
  file,
  ownUser,
  role,
  shiftConfiguration,
  shiftConfigurationDays,
  shiftConfigurationExceptions,
  superAccountRelation,
  uiConfiguration,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds, fileThumbnail, type UserMini, type UserRow } from "../lib/dto.ts";
import { enumName, Language } from "../lib/enums.ts";
import { notFound } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { uiShow } from "./company.ts";
import { roleDtos } from "./roles.ts";

/** Whose record, hourly rate included, the actor may see: with "view other" everyone's, else those they created and their own. */
export function canViewPerson(person: Pick<UserRow, "id" | "createdBy">): boolean {
  const me = actor().id;
  return can("view", "PEOPLE_AND_TEAMS") && (can("viewOther", "PEOPLE_AND_TEAMS") || person.createdBy === me || person.id === me);
}

/** For the pick lists of the whole company: the phone number only for whoever may view everyone. */
export function forPickList(person: UserMini): UserMini {
  return can("view", "PEOPLE_AND_TEAMS") && can("viewOther", "PEOPLE_AND_TEAMS") ? person : { ...person, phone: null };
}

export async function shiftDtos(ids: (number | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is number => id !== null))];
  if (!wanted.length) return new Map<number, never>();
  const [configs, days, exceptions] = await Promise.all([
    db.select().from(shiftConfiguration).where(inArray(shiftConfiguration.id, wanted)),
    db.select().from(shiftConfigurationDays).where(inArray(shiftConfigurationDays.shiftConfigurationId, wanted)),
    db
      .select()
      .from(shiftConfigurationExceptions)
      .where(inArray(shiftConfigurationExceptions.shiftConfigurationId, wanted))
      .orderBy(asc(shiftConfigurationExceptions.exceptionDate)),
  ]);
  return new Map(
    configs.map((c) => [
      c.id,
      {
        ...auditFields(c),
        days: days
          .filter((d) => d.shiftConfigurationId === c.id)
          .map(({ dayOfWeek, availabilityMinutes, enabled }) => ({ dayOfWeek, availabilityMinutes, enabled })),
        exceptions: exceptions
          .filter((e) => e.shiftConfigurationId === c.id)
          .map(({ exceptionDate, availabilityMinutes, enabled }) => ({ exceptionDate, availabilityMinutes, enabled })),
        enabled: c.enabled,
      },
    ]),
  );
}

async function superAccounts(userIds: number[]) {
  return db
    .select({
      childCompanyName: company.name,
      childCompanyId: company.id,
      childUserId: superAccountRelation.childUserId,
      superUserId: superAccountRelation.superUserId,
    })
    .from(superAccountRelation)
    .innerJoin(ownUser, eq(ownUser.id, superAccountRelation.childUserId))
    .innerJoin(company, eq(company.id, ownUser.companyId))
    .where(or(inArray(superAccountRelation.superUserId, userIds), inArray(superAccountRelation.childUserId, userIds)));
}

/** Java's UserResponseDTO for each row, in order. `shift` adds the shift configuration. */
export async function userDtos(rows: UserRow[], { shift = false } = {}) {
  if (!rows.length) return [];
  const companies = await byIds(company, rows.map((u) => u.companyId));
  const settingsIds = [...new Set([...companies.values()].map((c) => c.companySettingsId!))];
  const [roleRows, images, relations, uiRows, shifts] = await Promise.all([
    byIds(role, rows.map((u) => u.roleId)).then((m) => roleDtos([...m.values()])),
    byIds(file, rows.map((u) => u.imageId)),
    superAccounts(rows.map((u) => u.id)),
    db.select().from(uiConfiguration).where(inArray(uiConfiguration.companySettingsId, settingsIds)),
    shiftDtos(shift ? rows.map((u) => u.shiftConfigurationId) : []),
  ]);
  const roles = new Map(roleRows.map((r) => [r.id, r]));
  const ui = new Map(uiRows.map((r) => [r.companySettingsId, uiShow(r)]));
  return rows.map((u) => {
    const settingsId = companies.get(u.companyId!)?.companySettingsId ?? null;
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      role: roles.get(u.roleId) ?? null,
      rate: u.rate,
      jobTitle: u.jobTitle,
      firstName: u.firstName,
      lastName: u.lastName,
      phone: u.phone,
      ownsCompany: u.ownsCompany,
      companyId: u.companyId,
      companySettingsId: settingsId,
      userSettingsId: u.userSettingsId,
      image: fileThumbnail(images.get(u.imageId!)),
      superAccountRelations: relations.filter((r) => r.superUserId === u.id),
      parentSuperAccount: relations.find((r) => r.childUserId === u.id) ?? null,
      enabled: u.enabled,
      enabledInSubscription: u.enabledInSubscription,
      uiConfiguration: ui.get(settingsId!) ?? null,
      lastLogin: u.lastLogin,
      createdAt: u.createdAt,
      paddleUserId: u.paddleUserId,
      shiftConfiguration: (shift && shifts.get(u.shiftConfigurationId!)) || null,
      language: enumName(Language, u.language),
    };
  });
}

export async function userDtoById(id: number, options: { shift?: boolean } = {}) {
  const [row] = await db.select().from(ownUser).where(eq(ownUser.id, id));
  if (!row) throw notFound();
  const [dto] = await userDtos([row], options);
  return dto!;
}
