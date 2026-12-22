import { actorOrNull } from "./context.ts";

/** createdBy/updatedBy, which Spring's auditing filled in. Spread into inserts. */
export const createdByActor = () => {
  const id = actorOrNull()?.id ?? null;
  return { createdBy: id, updatedBy: id };
};
/** Spread into updates. */
export const updatedByActor = () => ({ updatedBy: actorOrNull()?.id ?? null });
