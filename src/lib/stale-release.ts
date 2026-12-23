// An old tab asks for a script the current release no longer has: load the new release.
const KEY = "wrenchio-release-reload";
let reloading = false;

/** True once a reload for a new release has started. */
export const isReloading = () => reloading;

/**
 * Reloads once per release: the same entry script asking again means the release itself is broken, so the
 * crash screen shows instead of a loop, however slow the reload was.
 */
export function reloadForNewRelease(): void {
  if (sessionStorage.getItem(KEY) === import.meta.url) return;
  sessionStorage.setItem(KEY, import.meta.url);
  reloading = true;
  window.location.reload();
}
