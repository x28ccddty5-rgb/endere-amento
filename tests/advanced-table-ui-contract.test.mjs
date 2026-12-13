import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const daily = readFileSync(new URL('../src/components/StockBalanceHistoryPanel.tsx', import.meta.url), 'utf8');
const mobile = readFileSync(new URL('../src/components/mobile/MobileShell.tsx', import.meta.url), 'utf8');
const columns = readFileSync(new URL('../src/lib/advancedTableColumns.ts', import.meta.url), 'utf8');
const model = readFileSync(new URL('../src/lib/advancedTableModel.ts', import.meta.url), 'utf8');
const toolbar = readFileSync(new URL('../src/components/AdvancedTableToolbar.tsx', import.meta.url), 'utf8');

const countMatches = (source, expression) => [...source.matchAll(expression)].length;

test('advanced table model supports typed filters, numeric ranges and AND composition', () => {
  assert.match(model, /greaterThan/);
  assert.match(model, /before/);
  assert.match(model, /startsWith/);
  assert.match(model, /between/);
  assert.match(model, /lower <= upper/);
  assert.match(model, /validFilters\.every/);
  assert.match(model, /normalize\("NFD"\)/);
});

test('filter and column controls render as floating click-triggered popovers with two-column layout', () => {
  assert.match(toolbar, /aria-expanded=\{filtersOpen\}/);
  assert.match(toolbar, /aria-expanded=\{columnsOpen\}/);
  assert.match(toolbar, /absolute left-0 top-full/);
  assert.match(toolbar, /grid grid-cols-2 gap-2/);
  assert.match(toolbar, /getAdvancedTableDisplayColumns\(columns\)/);
  assert.match(toolbar, /event\.key === "Escape"/);
});

test('stock search uses one advanced filter model plus only the above-palletization legacy checkbox', () => {
  assert.match(app, /const filtered = applyAdvancedTableFilters\(/);
  assert.match(app, /searchTablePreferences\.filters/);
  assert.match(app, /const filteredSlots = useMemo/);
  assert.match(app, /searchSorts\.length === 0/);
  assert.match(app, /toggleSearchSort\(field, event\.shiftKey\)/);
  assert.match(app, /Shift\+clique adiciona um critério de desempate/);
  assert.match(app, /const getStockSearchExportSnapshot = \(\)/);
  assert.match(app, /rows: filteredSlots\.slice\(\)/);
  assert.match(app, /visibleColumnKeys: \[\.\.\.searchTablePreferences\.visibleColumns\]/);
  assert.match(app, /snapshot\.rows\.map\(slot => createStockSearchSpreadsheetRow\(slot, snapshot\.options\)\)/);
  assert.match(app, /body: snapshot\.rows\.map\(slot => createStockSearchPdfRow\(slot, snapshot\.options\)\)/);
  assert.match(app, /getStockSearchPdfHeaders\(snapshot\.options\)/);
  assert.match(app, /Colunas exportadas/);

  const searchHeaderStart = app.indexOf('/* Cabeçalho compacto: filtros são gerenciados pelo menu avançado abaixo. */');
  const searchToolbarStart = app.indexOf('<AdvancedTableToolbar', searchHeaderStart);
  const searchHeader = app.slice(searchHeaderStart, searchToolbarStart);
  assert.ok(searchHeaderStart >= 0 && searchToolbarStart > searchHeaderStart);
  assert.match(searchHeader, /Apenas acima da paletização/);
  assert.doesNotMatch(searchHeader, /searchRef|searchDesc|searchModulo|filterEstoque|filterGalpao|filterRestricao|searchObservacao/);
  assert.doesNotMatch(app, /searchRef|searchDesc|searchModulo|filterEstoque|filterGalpao|filterRestricao|searchObservacao|histSearchSku|histFilterEstoque|histFilterModulo|histFilterPosicao/);
});

test('module range and composite address are filterable in stock search and movements', () => {
  assert.match(columns, /key: "modulo", label: "Módulo \/ Rua", type: "number", numberFormat: "module"/);
  assert.equal(countMatches(columns, /key: "endereco", label: "Endereço completo", type: "text", filterOnly: true/g), 3);
  assert.match(app, /case "endereco": return formatAdvancedTableAddress/);
  assert.match(app, /case "modulo": return normalizeAdvancedModuleNumber/);
});

test('unitary consultation filters all loaded positions with pagination and leaves launch draft branches separate', () => {
  assert.match(app, /const filteredUnitarySlots = useMemo/);
  assert.match(app, /paginatedUnitarySlots\.map/);
  assert.match(app, /UNITARY_POSITION_PAGE_SIZE = 100/);
  assert.doesNotMatch(app, /slots\.slice\(0, 150\)/);
  assert.match(app, /Painel de Lançamento em Lote/);
  assert.match(app, /selectedLaunchType === "lote"/);
  assert.match(app, /unitaryTablePreferences\.filters/);
});

test('movement table and Excel/PDF exports share the same advanced filters and sorting', () => {
  assert.match(app, /const filterHistoryRows = \(rows: readonly HistoricoMov\[\]\)/);
  assert.match(app, /const filteredHistory = filterHistoryRows\(historyForView\)/);
  assert.match(app, /const sortedFilteredHistory = sortHistoryRows\(filteredHistory\)/);
  assert.match(app, /const filteredExportData = sortHistoryRows\(filterHistoryRows\(exportData\)\)/);
  assert.match(app, /body: rows\.map\(row => row\.map\(value => value === null \|\| value === undefined \? "" : String\(value\)\)\)/);
  assert.match(app, /handleExportarHistoricoPDF/);
  assert.match(app, /XLSX\.writeFile\(workbook/);
  assert.match(app, /document\.save\(`historico_movimentacoes_/);
  assert.match(app, /requestReportExportPermission\(\["history\.view"\]\)/);
  assert.doesNotMatch(app, /histSearchSku|histFilterEstoque|histFilterModulo|histFilterPosicao/);
});

test('movement optional audit columns never expose slot_id or correcaoId', () => {
  const movementConfig = columns.slice(columns.indexOf('export const MOVEMENT_HISTORY_TABLE_COLUMNS'), columns.indexOf('export const DAILY_STOCK_HISTORY_TABLE_COLUMNS'));
  assert.match(movementConfig, /naturezaTransacao/);
  assert.match(movementConfig, /saldoAnterior/);
  assert.match(movementConfig, /saldoFinal/);
  assert.match(movementConfig, /restricao/);
  assert.doesNotMatch(movementConfig, /slot_id|slotId|correcaoId/i);
  assert.doesNotMatch(app.slice(app.indexOf('const exportHistoryFile'), app.indexOf('// A correção de divergências')), /slot_id|slotId|correcaoId/i);
});

test('daily SKU history enables advanced controls only when the desktop opts in', () => {
  assert.match(daily, /enableAdvancedTable = false/);
  assert.match(daily, /enableAdvancedTable && \(/);
  assert.match(app, /enableAdvancedTable\s+preferenceUserKey=\{tablePreferenceUserKey\}/);
  assert.doesNotMatch(mobile, /AdvancedTableToolbar|enableAdvancedTable/);
});

test('daily desktop search is exclusively advanced; mobile retains its existing reference/description search', () => {
  assert.match(daily, /enableAdvancedTable \? "" : normalizeSearchText\(appliedSearch\)/);
  assert.match(daily, /!enableAdvancedTable && \(/);
  assert.match(daily, /onClearFilters=\{tablePreferences\.resetFilters\}/);
  assert.doesNotMatch(mobile, /AdvancedTableToolbar|enableAdvancedTable/);
});

test('advanced preferences persist only table UI settings with a per-user, per-table key', () => {
  const hook = readFileSync(new URL('../src/hooks/useAdvancedTablePreferences.ts', import.meta.url), 'utf8');
  assert.match(hook, /eb_advanced_table_v/);
  assert.match(hook, /scope}:\$\{userKey/);
  assert.match(hook, /localStorage\.setItem/);
  assert.match(hook, /filters,\s*visibleColumns/);
  assert.match(hook, /filterOnly/);
  assert.doesNotMatch(hook, /saldo|slots|history/i);
});

test('all four table scopes render matching header and body visibility controls', () => {
  const searchScopeStart = app.indexOf('paginatedFilteredSlots.map((s) => {');
  const searchScope = app.slice(searchScopeStart, app.indexOf('/* TAB 3:', searchScopeStart));
  const unitaryScope = app.slice(app.indexOf('Situação Real-time das Posições'), app.indexOf('Painel de Lançamento em Lote'));
  const movementScope = app.slice(app.indexOf('Log Temporal de Movimentações'), app.indexOf('/* TAB 5: DIVERGÊNCIAS'));

  const scopes = [
    ['stock search', searchScope, 'searchTablePreferences'],
    ['unitary consultation', unitaryScope, 'unitaryTablePreferences'],
    ['movement history', movementScope, 'movementTablePreferences'],
  ];
  for (const [label, source, preferenceName] of scopes) {
    for (const key of ['estoque', 'referencia']) {
      assert.ok(source.includes(`${preferenceName}.visibleColumns.includes("${key}")`), `${label} should control ${key}`);
      assert.ok(source.includes(`${preferenceName}.visibleColumns`));
    }
  }

  for (const key of ['reference', 'description', 'pieces_e1', 'pieces_e2', 'pieces_e3', 'total_pieces', 'occupied_addresses', 'referenceStatus', 'capturedAt']) {
    assert.equal(daily.split(`visibleColumns.includes("${key}")`).length - 1, 2, `daily history should apply visibility to header and cell for ${key}`);
  }
});

test('daily Excel and PDF export a frozen snapshot of filtered rows with aligned PDF projection', () => {
  assert.ok(daily.indexOf('<AdvancedTableToolbar') < daily.indexOf('{rows.length > 0 && ('));
  assert.match(daily, /const rowsToExport = rows\.slice\(\)/);
  assert.match(daily, /rowsToExport\.map\(row => createStockBalanceHistorySpreadsheetRow\(row, enableAdvancedTable\)\)/);
  assert.match(daily, /body: rowsToExport\.map\(row => createStockBalanceHistoryPdfRow/);
  assert.match(daily, /getStockBalanceHistoryPdfHeaders\(enableAdvancedTable\)/);
  assert.match(daily, /const filterSummary = getAppliedFilterSummary\(\)/);
  assert.doesNotMatch(daily, /<section className="overflow-hidden/);
});
