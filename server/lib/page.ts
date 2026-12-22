/** The page shape Spring Data returned; the web app and integrations read it. */
export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  numberOfElements: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

export function page<T>(content: T[], total: number, at: { pageNum: number; pageSize: number }): Page<T> {
  const totalPages = Math.ceil(total / at.pageSize);
  return {
    content,
    totalElements: total,
    totalPages,
    number: at.pageNum,
    size: at.pageSize,
    numberOfElements: content.length,
    first: at.pageNum === 0,
    last: at.pageNum >= totalPages - 1,
    empty: content.length === 0,
  };
}
