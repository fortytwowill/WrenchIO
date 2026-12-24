// Ending the session on the server. The cookie is HTTP-only: only the server's answer removes it, so a
// sign-out the server did not confirm is remembered on this device and repeated until it does.
import { api } from "../api/client";

const PENDING = "wrenchio-sign-out-pending";

/** Whether this browser may still hold a session someone signed out of. */
export const signOutPending = (): boolean => localStorage.getItem(PENDING) === "1";

/** The cookie now belongs to a new sign-in: there is nothing left to end. */
export const forgetSignOut = (): void => localStorage.removeItem(PENDING);

let running: Promise<void> | null = null;

/** Ends the session a person signed out of, if one is left. Rejects while the server does not confirm. */
export function finishSignOut(): Promise<void> {
  if (!signOutPending()) return Promise.resolve();
  running ??= api
    .post("auth/sign-out")
    .then(forgetSignOut)
    .finally(() => {
      running = null;
    });
  return running;
}

/** Signs out: remembered first, so closing the page in between does not lose it. */
export function startSignOut(): Promise<void> {
  localStorage.setItem(PENDING, "1");
  return finishSignOut();
}
