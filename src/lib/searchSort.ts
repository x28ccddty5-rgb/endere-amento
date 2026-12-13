export type SearchSortDirection = "asc" | "desc";

export interface SearchSortRule<Field extends string = string> {
  field: Field;
  direction: SearchSortDirection;
}

/**
 * A normal click makes the selected field the only (primary) sort.
 * Shift-click preserves the existing sort list and adds/toggles a tie-breaker.
 */
export const toggleSearchSortRules = <Field extends string>(
  current: readonly SearchSortRule<Field>[],
  field: Field,
  additive = false,
): SearchSortRule<Field>[] => {
  if (!additive) {
    if (current.length === 1 && current[0].field === field) {
      return current[0].direction === "asc" ? [{ field, direction: "desc" }] : [];
    }
    if (current.length > 1 && current[0].field === field) {
      return current[0].direction === "asc" ? [{ field, direction: "desc" }] : [];
    }
    return [{ field, direction: "asc" }];
  }

  const existingIndex = current.findIndex(rule => rule.field === field);
  if (existingIndex === -1) return [...current, { field, direction: "asc" }];

  const existing = current[existingIndex];
  if (existing.direction === "asc") {
    return current.map((rule, index) => index === existingIndex
      ? { ...rule, direction: "desc" }
      : rule);
  }
  return current.filter((_, index) => index !== existingIndex);
};
