// The API still writes the old app's addresses into emails and redirects. Map them to ours.
const PAGES: [RegExp, string][] = [
  [/^\/app\/inventory\/parts/, "/parts"],
  [/^\/app\/people-teams.*/, "/people"],
  [/^\/app\/subscription.*/, "/"],
  [/^\/app/, ""],
  [/^\/account\/register$/, "/sign-up"],
  [/^\/account\/recover-password$/, "/recover-password"],
  [/^\/account.*/, "/sign-in"],
];

export function legacyTarget(pathname: string, search: string): string {
  const [from, to] = PAGES.find(([from]) => from.test(pathname))!;
  return (pathname.replace(from, to).replace(/\/+$/, "") || "/") + search;
}
