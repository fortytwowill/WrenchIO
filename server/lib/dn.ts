/** The organisational units of an LDAP distinguished name, as written there. An escaped comma belongs to the value it is in. */
export const unitsOf = (dn: string): string[] =>
  (dn.match(/(?:\\.|[^\\,])+/gs) ?? []).filter((part) => /^ou=/i.test(part)).map((part) => part.slice(3).trim());
