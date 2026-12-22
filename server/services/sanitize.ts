const stripper = new HTMLRewriter()
  .on("script, style", { element: (el) => void el.remove() })
  .on("*", { element: (el) => void el.removeAndKeepContent() })
  .onDocument({ comments: (comment) => void comment.remove() });

/** Java's Sanitizer.cleanText: all markup removed, text kept. Null and empty pass through. */
export function cleanText<T extends string | null | undefined>(input: T): T {
  if (!input) return input;
  return stripper.transform(input).trim() as T;
}
