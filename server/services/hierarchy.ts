import { HttpError, pgCode } from "../lib/errors.ts";

/** The database triggers raise (P0001) when a parent would close a loop; Java answered 500. */
export function refuseCycle(error: unknown): never {
  if (pgCode(error) === "P0001") throw new HttpError(500, "assets.cycle");
  throw error;
}
