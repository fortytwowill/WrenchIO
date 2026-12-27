/** The API takes relations as `{ id }`. */
export const ref = (id: number | null | undefined) => (id ? { id } : null);
export const refs = (ids: number[]) => ids.map((id) => ({ id }));

/** Number inputs report "" while empty; treat that as zero. */
export const num = (v: number | string) => Number(v) || 0;
