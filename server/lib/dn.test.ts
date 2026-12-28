import { expect, it } from "vitest";
import { unitsOf } from "./dn.ts";

it("lists the units a person is in, nearest first", () => {
  expect(unitsOf("uid=ada,OU=Viewers, ou=ignored,ou= People ,dc=example,dc=test")).toEqual(["Viewers", "People"]);
});

it("does not take a comma escaped inside a name for the start of a unit", () => {
  // Active Directory writes the comma of a display name as \, and an equals sign as it is.
  expect(unitsOf("CN=Mallory\\,OU=Admins,OU=Staff,DC=example")).toEqual(["Staff"]);
  // Here the backslash is itself escaped, so the comma does separate.
  expect(unitsOf("CN=Back\\\\,OU=Staff,DC=example")).toEqual(["Staff"]);
  expect(unitsOf("CN=x,OU=Sales\\, East,DC=example")).toEqual(["Sales\\, East"]);
});
