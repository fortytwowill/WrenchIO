import { HttpError, pgCode } from "../lib/errors.ts";

/** The database triggers raise (P0001) when a parent would close a loop: the input is refused, not a server fault. */
export function refuseCycle(error: unknown): never {
  if (pgCode(error) === "P0001") throw new HttpError(406, "assets.cycle");
  throw error;
}
