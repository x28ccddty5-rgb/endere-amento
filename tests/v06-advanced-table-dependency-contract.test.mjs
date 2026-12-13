import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.tsx');
const model = read('../src/lib/advancedTableModel.ts');
const columns = read('../src/lib/advancedTableColumns.ts');
const toolbar = read('../src/components/AdvancedTableToolbar.tsx');
const preferences = read('../src/hooks/useAdvancedTablePreferences.ts');
const tsconfig = JSON.parse(read('../tsconfig.json'));

test('the V05 App imports every helper exported by the bundled advanced table model', () => {
  for (const exportedName of [
    'applyAdvancedTableFilters',
    'formatAdvancedTableAddress',
    'normalizeAdvancedModuleNumber',
    'getAdvancedTableOperatorLabel',
  ]) {
    assert.match(model, new RegExp(`export const ${exportedName}\\b`), `${exportedName} must be exported`);
    assert.match(app, new RegExp(`\\b${exportedName}\\b`), `${exportedName} must be used by App`);
  }
});

test('the bundled filter model and toolbar agree on the numeric range contract', () => {
  assert.match(model, /\| "between"/);
  assert.match(model, /valueTo\?: string/);
  assert.match(model, /filter\.operator === "between"/);
  assert.match(toolbar, /valueTo/);
  assert.match(toolbar, /"between"/);
});

test('the preferences hook and model agree on filter-only columns', () => {
  assert.match(model, /filterOnly\?: boolean/);
  assert.match(model, /export const getAdvancedTableDisplayColumns/);
  assert.match(preferences, /getAdvancedTableDisplayColumns/);
  assert.match(preferences, /filterOnly/);
});

test('the App column definitions are part of the same bundled dependency set', () => {
  for (const name of [
    'STOCK_SEARCH_TABLE_COLUMNS',
    'UNITARY_POSITION_TABLE_COLUMNS',
    'MOVEMENT_HISTORY_TABLE_COLUMNS',
    'DAILY_STOCK_HISTORY_TABLE_COLUMNS',
  ]) {
    assert.match(columns, new RegExp(`export const ${name}\\b`));
    assert.match(app, new RegExp(`\\b${name}\\b`));
  }
});

test('frontend TypeScript validation excludes Supabase Deno Edge Functions explicitly', () => {
  assert.deepEqual(tsconfig.include, ['src', 'vite.config.ts']);
  assert.ok(tsconfig.exclude.includes('supabase/functions'));
});
