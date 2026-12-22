// The API still writes the old app's addresses into emails and redirects. Map them to ours.
const PAGES: [RegExp, string][] = [
  [/^\/app\/inventory\/parts/, "/parts"],
  [/^\/app\/people-teams.*/, "/people"],
  [/^\/app\/subscription.*/, "/"],
  [/^\/app/, ""],
  [/^\/account\/register$/, "/sign-up"],
  [/^\/account\/recover-password$/, "/recover-password"],
  [/^\/account\/reset-password$/, "/reset-password"],
  [/^\/account.*/, "/sign-in"],
];

export function legacyTarget(pathname: string, search: string): string {
  // The router ignores letter case, these patterns do not: an odd link goes home instead of crashing.
  const page = PAGES.find(([from]) => from.test(pathname));
  if (!page) return "/";
  const [from, to] = page;
  return (pathname.replace(from, to).replace(/\/+$/, "") || "/") + search;
}
