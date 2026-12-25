/** Spring `Pageable` query parameters (page, size, sort=name,desc). */
import { asc, desc, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Request } from "express";
import { MAX_PAGE_NUM } from "../lib/search.ts";

export function pageable(req: Request, columns: Record<string, PgColumn>, id: PgColumn) {
  const pageNum = Math.min(MAX_PAGE_NUM, Math.max(0, Math.trunc(Number(req.query.page)) || 0));
  const pageSize = Math.min(2000, Math.max(1, Math.trunc(Number(req.query.size)) || 20));
  const sorts = [req.query.sort].flat().filter((s): s is string => typeof s === "string");
  const order: SQL[] = sorts.flatMap((sort) => {
    const [name = "", direction = ""] = sort.split(",");
    const column = Object.hasOwn(columns, name) ? columns[name] : undefined;
    if (!column) return [];
    return [direction.toLowerCase() === "desc" ? desc(column) : asc(column)];
  });
  return { pageNum, pageSize, order: [...order, asc(id)] };
}
