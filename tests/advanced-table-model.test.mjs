import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdvancedTableFilters,
  getAdvancedTableDefaultVisibleColumns,
  matchesAdvancedTableFilter,
  parseAdvancedTablePreferences,
} from '../src/lib/advancedTableModel.ts';

const columns = [
  { key: 'description', label: 'Descrição', type: 'text' },
  { key: 'balance', label: 'Saldo', type: 'number' },
  { key: 'date', label: 'Data', type: 'date' },
  { key: 'stock', label: 'Estoque', type: 'select', options: [{ value: '2', label: 'E2' }] },
  { key: 'optional', label: 'Extra', type: 'text', defaultVisible: false },
];

test('text filters normalize accents and support contains, equals and starts-with', () => {
  const candidate = 'Xícara de Café Orgânico';
  assert.equal(matchesAdvancedTableFilter(candidate, { id: '1', columnKey: 'description', operator: 'contains', value: 'cafe organico' }, columns[0]), true);
  assert.equal(matchesAdvancedTableFilter(candidate, { id: '2', columnKey: 'description', operator: 'equals', value: 'xicara de cafe organico' }, columns[0]), true);
  assert.equal(matchesAdvancedTableFilter(candidate, { id: '3', columnKey: 'description', operator: 'startsWith', value: 'xicara' }, columns[0]), true);
});

test('numeric filters compare raw numbers and reject invalid comparison values', () => {
  const balance = columns[1];
  assert.equal(matchesAdvancedTableFilter(1250, { id: '1', columnKey: 'balance', operator: 'greaterThan', value: '1000' }, balance), true);
  assert.equal(matchesAdvancedTableFilter(1250, { id: '2', columnKey: 'balance', operator: 'lessOrEqual', value: '1250' }, balance), true);
  assert.equal(matchesAdvancedTableFilter(1250, { id: '3', columnKey: 'balance', operator: 'equals', value: 'abc' }, balance), false);
});

test('date filters accept ISO and Brazilian dates and preserve chronological order', () => {
  const date = columns[2];
  assert.equal(matchesAdvancedTableFilter('2026-11-18T10:35:00', { id: '1', columnKey: 'date', operator: 'before', value: '2026-11-19' }, date), true);
  assert.equal(matchesAdvancedTableFilter('18/11/2026', { id: '2', columnKey: 'date', operator: 'equals', value: '2026-11-18' }, date), true);
  assert.equal(matchesAdvancedTableFilter('invalid', { id: '3', columnKey: 'date', operator: 'after', value: '2026-11-01' }, date), false);
});

test('select filters use normalized equality and inequality', () => {
  const stock = columns[3];
  assert.equal(matchesAdvancedTableFilter('E2', { id: '1', columnKey: 'stock', operator: 'equals', value: '2' }, stock), false);
  assert.equal(matchesAdvancedTableFilter('2', { id: '2', columnKey: 'stock', operator: 'equals', value: '2' }, stock), true);
  assert.equal(matchesAdvancedTableFilter('3', { id: '3', columnKey: 'stock', operator: 'notEquals', value: '2' }, stock), true);
});

test('empty and not-empty operators distinguish zero from a blank value', () => {
  const balance = columns[1];
  assert.equal(matchesAdvancedTableFilter(0, { id: '1', columnKey: 'balance', operator: 'isEmpty', value: '' }, balance), false);
  assert.equal(matchesAdvancedTableFilter('', { id: '2', columnKey: 'balance', operator: 'isEmpty', value: '' }, balance), true);
  assert.equal(matchesAdvancedTableFilter(0, { id: '3', columnKey: 'balance', operator: 'isNotEmpty', value: '' }, balance), true);
});

test('multiple criteria are combined with AND and preserve original row objects', () => {
  const rows = [
    { id: 'a', description: 'Café azul', balance: 20, date: '2026-11-18', stock: '2' },
    { id: 'b', description: 'Café azul', balance: 5, date: '2026-11-18', stock: '3' },
    { id: 'c', description: 'Café branco', balance: 25, date: '2026-11-17', stock: '2' },
  ];
  const filters = [
    { id: '1', columnKey: 'description', operator: 'contains', value: 'cafe' },
    { id: '2', columnKey: 'balance', operator: 'greaterOrEqual', value: '20' },
    { id: '3', columnKey: 'stock', operator: 'equals', value: '2' },
    { id: '4', columnKey: 'date', operator: 'equals', value: '2026-11-18' },
  ];
  const result = applyAdvancedTableFilters(rows, filters, columns, (row, key) => row[key]);
  assert.deepEqual(result.map(row => row.id), ['a']);
  assert.equal(result[0], rows[0]);
});

test('stored preferences discard unknown columns and invalid filters', () => {
  const stored = JSON.stringify({
    version: 1,
    visibleColumns: ['description', 'unknown'],
    filters: [
      { id: 'valid', columnKey: 'balance', operator: 'greaterThan', value: '10' },
      { id: 'invalid', columnKey: 'balance', operator: 'contains', value: '10' },
      { id: 'missing-column', columnKey: 'private', operator: 'equals', value: 'x' },
    ],
  });
  const parsed = parseAdvancedTablePreferences(stored, columns);
  assert.deepEqual(parsed.visibleColumns, ['description']);
  assert.deepEqual(parsed.filters.map(filter => filter.id), ['valid']);
});

test('malformed or outdated preferences fall back to safe defaults', () => {
  assert.deepEqual(getAdvancedTableDefaultVisibleColumns(columns), ['description', 'balance', 'date', 'stock']);
  assert.deepEqual(parseAdvancedTablePreferences('{bad json', columns), {
    filters: [],
    visibleColumns: ['description', 'balance', 'date', 'stock'],
  });
  assert.deepEqual(parseAdvancedTablePreferences(JSON.stringify({ version: 99, filters: [], visibleColumns: [] }), columns), {
    filters: [],
    visibleColumns: ['description', 'balance', 'date', 'stock'],
  });
});

test('module range accepts M10 through M20 inclusively and compares numeric module values', async () => {
  const {
    isAdvancedTableFilterValid,
    normalizeAdvancedModuleNumber,
  } = await import('../src/lib/advancedTableModel.ts');
  const moduleColumn = { key: 'module', label: 'Módulo / Rua', type: 'number', numberFormat: 'module' };
  const range = { id: 'module-range', columnKey: 'module', operator: 'between', value: 'M10', valueTo: 'M20' };

  assert.equal(normalizeAdvancedModuleNumber('M10'), 10);
  assert.equal(normalizeAdvancedModuleNumber('RM20'), 20);
  assert.equal(isAdvancedTableFilterValid(range, [moduleColumn]), true);
  assert.equal(matchesAdvancedTableFilter(10, range, moduleColumn), true);
  assert.equal(matchesAdvancedTableFilter('M15', range, moduleColumn), true);
  assert.equal(matchesAdvancedTableFilter('RM20', range, moduleColumn), true);
  assert.equal(matchesAdvancedTableFilter(9, range, moduleColumn), false);
  assert.equal(matchesAdvancedTableFilter(21, range, moduleColumn), false);
  assert.equal(isAdvancedTableFilterValid({ ...range, value: 'M21' }, [moduleColumn]), false);
  assert.equal(isAdvancedTableFilterValid({ ...range, valueTo: '' }, [moduleColumn]), false);
});

test('composite address filter can target a complete stock, module and position', async () => {
  const { formatAdvancedTableAddress } = await import('../src/lib/advancedTableModel.ts');
  const addressColumn = { key: 'address', label: 'Endereço completo', type: 'text', filterOnly: true };
  const row = { stock: '3', module: '7', position: 'A1' };
  const formatted = formatAdvancedTableAddress(row.stock, row.module, row.position);
  assert.equal(formatted, 'E3M7A1');
  assert.equal(matchesAdvancedTableFilter(formatted, {
    id: 'address-filter', columnKey: 'address', operator: 'equals', value: 'E3M7A1',
  }, addressColumn), true);
});

test('filter-only columns are available to criteria but never saved as visible table columns', () => {
  const columnsWithFilterOnly = [
    { key: 'stock', label: 'Estoque', type: 'select' },
    { key: 'address', label: 'Endereço completo', type: 'text', filterOnly: true },
  ];
  assert.deepEqual(getAdvancedTableDefaultVisibleColumns(columnsWithFilterOnly), ['stock']);
  const parsed = parseAdvancedTablePreferences(JSON.stringify({
    version: 1,
    filters: [{ id: 'address', columnKey: 'address', operator: 'equals', value: 'E3M7A1' }],
    visibleColumns: ['stock', 'address'],
  }), columnsWithFilterOnly);
  assert.deepEqual(parsed.visibleColumns, ['stock']);
  assert.equal(parsed.filters.length, 1);
});
