// An old tab asks for a script the current release no longer has: load the new release.
const KEY = "wrenchio-release-reload";
let reloading = false;

/** True once a reload for a new release has started. */
export const isReloading = () => reloading;

/** Reloads, at most once in ten seconds, so a release that is really broken shows the crash screen instead of looping. */
export function reloadForNewRelease(): void {
  if (Date.now() - Number(sessionStorage.getItem(KEY)) < 10_000) return;
  sessionStorage.setItem(KEY, String(Date.now()));
  reloading = true;
  window.location.reload();
}
