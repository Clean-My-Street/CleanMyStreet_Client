// Case- and accent-insensitive search across a few text fields. Every word in
// the query must appear in at least one field, so "rubble durban" finds a
// construction site on Durban Road.
export function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function matchesSearch(
  query: string,
  ...fields: (string | null | undefined)[]
): boolean {
  const words = normalizeForSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeForSearch(fields.filter(Boolean).join(" "));
  return words.every((word) => haystack.includes(word));
}
