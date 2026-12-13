export type AdvancedTableFieldType = "text" | "number" | "date" | "select";

export interface AdvancedTableOption {
  value: string;
  label: string;
}

export interface AdvancedTableColumn {
  key: string;
  label: string;
  type: AdvancedTableFieldType;
  defaultVisible?: boolean;
  /** Filter-only fields participate in the filter selector but are never table columns. */
  filterOnly?: boolean;
  /** Module fields store numeric values with an optional M/R prefix (for example M10). */
  numberFormat?: "module";
  options?: readonly AdvancedTableOption[];
}

export type AdvancedTableOperator =
  | "contains"
  | "equals"
  | "notEquals"
  | "startsWith"
  | "greaterThan"
  | "greaterOrEqual"
  | "lessThan"
  | "lessOrEqual"
  | "between"
  | "before"
  | "after"
  | "isEmpty"
  | "isNotEmpty";

export interface AdvancedTableFilter {
  id: string;
  columnKey: string;
  operator: AdvancedTableOperator;
  value: string;
  valueTo?: string;
}

export interface AdvancedTablePreferences {
  filters: AdvancedTableFilter[];
  visibleColumns: string[];
}

export const ADVANCED_TABLE_PREFERENCES_VERSION = 1;

const OPERATORS_BY_TYPE: Record<AdvancedTableFieldType, readonly AdvancedTableOperator[]> = {
  text: ["contains", "equals", "notEquals", "startsWith", "isEmpty", "isNotEmpty"],
  number: ["equals", "notEquals", "greaterThan", "greaterOrEqual", "lessThan", "lessOrEqual", "between", "isEmpty", "isNotEmpty"],
  date: ["equals", "before", "after", "isEmpty", "isNotEmpty"],
  select: ["equals", "notEquals", "isEmpty", "isNotEmpty"],
};

export const getAdvancedTableOperators = (
  type: AdvancedTableFieldType,
): readonly AdvancedTableOperator[] => OPERATORS_BY_TYPE[type];

export const getAdvancedTableDisplayColumns = (
  columns: readonly AdvancedTableColumn[],
): AdvancedTableColumn[] => columns.filter(column => !column.filterOnly);

export const getAdvancedTableDefaultVisibleColumns = (
  columns: readonly AdvancedTableColumn[],
): string[] => getAdvancedTableDisplayColumns(columns)
  .filter(column => column.defaultVisible !== false)
  .map(column => column.key);

export const getAdvancedTableOperatorLabel = (operator: AdvancedTableOperator): string => {
  const labels: Record<AdvancedTableOperator, string> = {
    contains: "Contém",
    equals: "Igual a",
    notEquals: "Diferente de",
    startsWith: "Começa com",
    greaterThan: "Maior que",
    greaterOrEqual: "Maior ou igual a",
    lessThan: "Menor que",
    lessOrEqual: "Menor ou igual a",
    between: "Entre",
    before: "Antes de",
    after: "Depois de",
    isEmpty: "Está vazio",
    isNotEmpty: "Não está vazio",
  };
  return labels[operator];
};

export const normalizeAdvancedTableText = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();

const isEmptyValue = (value: unknown): boolean =>
  value === null || value === undefined || String(value).trim() === "";

const toNumber = (value: unknown, column?: AdvancedTableColumn): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (isEmptyValue(value)) return null;
  let normalized = String(value).trim().replace(/\s/g, "").replace(",", ".");
  if (column?.numberFormat === "module") {
    normalized = normalized.replace(/^(?:RM|[MR])/i, "");
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

export const normalizeAdvancedModuleNumber = (value: unknown): number | null =>
  toNumber(value, { key: "modulo", label: "Módulo / Rua", type: "number", numberFormat: "module" });

export const formatAdvancedTableAddress = (
  stock: unknown,
  module: unknown,
  position: unknown,
): string => {
  const stockValue = String(stock ?? "").trim().toUpperCase().replace(/^E/i, "");
  const moduleValue = String(module ?? "").trim().toUpperCase().replace(/^(?:RM|[MR])/i, "");
  const positionValue = String(position ?? "").trim().toUpperCase();
  return stockValue && moduleValue ? `E${stockValue}M${moduleValue}${positionValue}` : "";
};

const toIsoDate = (value: unknown): string | null => {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  if (isEmptyValue(value)) return null;
  const raw = String(value).trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (iso) return iso[1];
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
};

export const isAdvancedTableFilterValid = (
  filter: AdvancedTableFilter,
  columns: readonly AdvancedTableColumn[],
): boolean => {
  const column = columns.find(item => item.key === filter.columnKey);
  if (!column || !getAdvancedTableOperators(column.type).includes(filter.operator)) return false;
  if (!filter.id || typeof filter.value !== "string") return false;
  if (filter.operator === "isEmpty" || filter.operator === "isNotEmpty") return true;
  if (filter.value.trim() === "") return false;
  if (filter.operator === "between") {
    if (column.type !== "number" || typeof filter.valueTo !== "string" || filter.valueTo.trim() === "") return false;
    const lower = toNumber(filter.value, column);
    const upper = toNumber(filter.valueTo, column);
    return lower !== null && upper !== null && lower <= upper;
  }
  if (column.type === "number") return toNumber(filter.value, column) !== null;
  return true;
};

export const parseAdvancedTablePreferences = (
  rawValue: string | null,
  columns: readonly AdvancedTableColumn[],
): AdvancedTablePreferences => {
  const defaults = getAdvancedTableDefaultVisibleColumns(columns);
  if (!rawValue) return { filters: [], visibleColumns: defaults };

  try {
    const parsed = JSON.parse(rawValue) as Partial<AdvancedTablePreferences> & { version?: number };
    if (parsed.version !== ADVANCED_TABLE_PREFERENCES_VERSION) {
      return { filters: [], visibleColumns: defaults };
    }

    const knownKeys = new Set(getAdvancedTableDisplayColumns(columns).map(column => column.key));
    const candidateColumns = Array.isArray(parsed.visibleColumns)
      ? [...new Set(parsed.visibleColumns.filter((key): key is string => typeof key === "string" && knownKeys.has(key)))]
      : defaults;
    const visibleColumns = candidateColumns.length > 0 ? candidateColumns : defaults;
    const filters = Array.isArray(parsed.filters)
      ? parsed.filters
          .filter((item): item is AdvancedTableFilter => Boolean(
            item && typeof item === "object" &&
            typeof (item as AdvancedTableFilter).id === "string" &&
            typeof (item as AdvancedTableFilter).columnKey === "string" &&
            typeof (item as AdvancedTableFilter).operator === "string" &&
            typeof (item as AdvancedTableFilter).value === "string" &&
            ((item as AdvancedTableFilter).valueTo === undefined || typeof (item as AdvancedTableFilter).valueTo === "string"),
          ))
          .filter(filter => isAdvancedTableFilterValid(filter, columns))
          .slice(0, 50)
      : [];

    return { filters, visibleColumns };
  } catch {
    return { filters: [], visibleColumns: defaults };
  }
};

export const matchesAdvancedTableFilter = (
  candidate: unknown,
  filter: AdvancedTableFilter,
  column: AdvancedTableColumn,
): boolean => {
  if (filter.operator === "isEmpty") return isEmptyValue(candidate);
  if (filter.operator === "isNotEmpty") return !isEmptyValue(candidate);
  if (isEmptyValue(filter.value)) return true;

  switch (column.type) {
    case "number": {
      const actual = toNumber(candidate, column);
      const expected = toNumber(filter.value, column);
      if (actual === null || expected === null) return false;
      if (filter.operator === "between") {
        const upper = toNumber(filter.valueTo, column);
        return upper !== null && expected <= upper && actual >= expected && actual <= upper;
      }
      switch (filter.operator) {
        case "equals": return actual === expected;
        case "notEquals": return actual !== expected;
        case "greaterThan": return actual > expected;
        case "greaterOrEqual": return actual >= expected;
        case "lessThan": return actual < expected;
        case "lessOrEqual": return actual <= expected;
        default: return false;
      }
    }
    case "date": {
      const actual = toIsoDate(candidate);
      const expected = toIsoDate(filter.value);
      if (!actual || !expected) return false;
      switch (filter.operator) {
        case "equals": return actual === expected;
        case "before": return actual < expected;
        case "after": return actual > expected;
        default: return false;
      }
    }
    case "select": {
      const actual = normalizeAdvancedTableText(candidate);
      const expected = normalizeAdvancedTableText(filter.value);
      if (filter.operator === "equals") return actual === expected;
      if (filter.operator === "notEquals") return actual !== expected;
      return false;
    }
    case "text": {
      const actual = normalizeAdvancedTableText(candidate);
      const expected = normalizeAdvancedTableText(filter.value);
      switch (filter.operator) {
        case "contains": return actual.includes(expected);
        case "equals": return actual === expected;
        case "notEquals": return actual !== expected;
        case "startsWith": return actual.startsWith(expected);
        default: return false;
      }
    }
    default:
      return false;
  }
};

export const applyAdvancedTableFilters = <TRow,>(
  rows: readonly TRow[],
  filters: readonly AdvancedTableFilter[],
  columns: readonly AdvancedTableColumn[],
  getValue: (row: TRow, columnKey: string) => unknown,
): TRow[] => {
  const validFilters = filters.filter(filter => isAdvancedTableFilterValid(filter, columns));
  if (validFilters.length === 0) return [...rows];

  const columnsByKey = new Map(columns.map(column => [column.key, column]));
  return rows.filter(row => validFilters.every(filter => {
    const column = columnsByKey.get(filter.columnKey);
    return Boolean(column && matchesAdvancedTableFilter(getValue(row, filter.columnKey), filter, column));
  }));
};
