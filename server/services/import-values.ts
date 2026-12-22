/** Words people write in import files. */
import { messages } from "../i18n/index.ts";

const TRUE_WORDS = new Set(["true", "yes", "oui", "evet", "sí", "si"]);
export const isTrue = (value: string | null): boolean => value !== null && TRUE_WORDS.has(value.trim().toLowerCase());

/** An enum from its name or its en/fr/es label. */
export function enumFrom<T extends string>(values: readonly T[], text: string | null): T | null {
  if (text === null) return null;
  const wanted = text.trim().toLowerCase().replace(/\s+/g, " ");
  return (
    values.find(
      (value) =>
        value.toLowerCase() === wanted ||
        value.toLowerCase().replace(/_/g, " ") === wanted ||
        Object.values(messages).some((m) => m.data?.[value]?.toLowerCase() === wanted),
    ) ?? null
  );
}
