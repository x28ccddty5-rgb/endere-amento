import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ADVANCED_TABLE_PREFERENCES_VERSION,
  getAdvancedTableDefaultVisibleColumns,
  getAdvancedTableDisplayColumns,
  parseAdvancedTablePreferences,
  type AdvancedTableColumn,
  type AdvancedTableFilter,
} from "../lib/advancedTableModel";

export interface AdvancedTablePreferenceState {
  filters: AdvancedTableFilter[];
  setFilters: (filters: AdvancedTableFilter[] | ((current: AdvancedTableFilter[]) => AdvancedTableFilter[])) => void;
  visibleColumns: string[];
  setVisibleColumns: (columns: string[] | ((current: string[]) => string[])) => void;
  resetFilters: () => void;
  showDefaultColumns: () => void;
  showAllColumns: () => void;
}

export const useAdvancedTablePreferences = (
  scope: string,
  userKey: string,
  columns: readonly AdvancedTableColumn[],
  enabled = true,
): AdvancedTablePreferenceState => {
  const storageKey = `eb_advanced_table_v${ADVANCED_TABLE_PREFERENCES_VERSION}:${scope}:${userKey || "anonymous"}`;
  const columnsSignature = useMemo(
    () => JSON.stringify(columns.map(({ key, defaultVisible, filterOnly }) => ({ key, defaultVisible, filterOnly }))),
    [columns],
  );
  const defaultVisibleColumns = useMemo(
    () => getAdvancedTableDefaultVisibleColumns(columns),
    // columnsSignature represents the preference-relevant parts of the definition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columnsSignature],
  );

  const [filters, setFilters] = useState<AdvancedTableFilter[]>([]);
  const [visibleColumns, setVisibleColumns] = useState<string[]>(defaultVisibleColumns);
  const [loadedStorageKey, setLoadedStorageKey] = useState<string | null>(null);

  useEffect(() => {
    setLoadedStorageKey(null);
    if (!enabled) {
      setFilters([]);
      setVisibleColumns(defaultVisibleColumns);
      setLoadedStorageKey(storageKey);
      return;
    }

    try {
      const stored = window.localStorage.getItem(storageKey);
      const preferences = parseAdvancedTablePreferences(stored, columns);
      setFilters(preferences.filters);
      setVisibleColumns(preferences.visibleColumns);
    } catch {
      setFilters([]);
      setVisibleColumns(defaultVisibleColumns);
    }
    setLoadedStorageKey(storageKey);
  }, [storageKey, columnsSignature, enabled, defaultVisibleColumns, columns]);

  useEffect(() => {
    if (!enabled || loadedStorageKey !== storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({
        version: ADVANCED_TABLE_PREFERENCES_VERSION,
        filters,
        visibleColumns,
      }));
    } catch {
      // Preferences are optional; storage failures must not block table queries.
    }
  }, [enabled, loadedStorageKey, storageKey, filters, visibleColumns]);

  const resetFilters = useCallback(() => setFilters([]), []);
  const showDefaultColumns = useCallback(() => setVisibleColumns(defaultVisibleColumns), [defaultVisibleColumns]);
  const showAllColumns = useCallback(() => setVisibleColumns(getAdvancedTableDisplayColumns(columns).map(column => column.key)), [columns]);

  return {
    filters,
    setFilters,
    visibleColumns,
    setVisibleColumns,
    resetFilters,
    showDefaultColumns,
    showAllColumns,
  };
};
