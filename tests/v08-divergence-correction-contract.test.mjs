import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = path => readFileSync(resolve(process.cwd(), path), 'utf8');
const app = read('src/App.tsx');
const desktop = read('src/components/DivergenciasPanel.tsx');
const mobile = read('src/components/mobile/MobileShell.tsx');
const migration = read('docs/sql/v08-candidate/V08_LOCAL_ONLY_CANDIDATE.sql');

const functionBody = (source, name, nextMarker) => {
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION public.${name}`);
  assert.notEqual(start, -1, `${name} must exist`);
  const end = source.indexOf(nextMarker, start);
  return source.slice(start, end < 0 ? source.length : end);
};

test('desktop and mobile route one Divergencias operation to the E1 or E2/E3 handler', () => {
  assert.match(app, /onResolveE1SkuDivergencia=\{handleResolveE1SkuDivergencia\}/);
  assert.match(app, /onReclassifyAuxiliaryIdentity=\{handleReclassifyAuxiliaryIdentity\}/);
  assert.match(desktop, /String\(div\.estoque\)\.replace\(\/\^E\/i, ""\) === "1"/);
  assert.match(mobile, /String\(selectedDivergencia\.estoque\)\.replace\(\/\^E\/i, ""\) === "1"/);
  assert.match(desktop, /groupDivergences\(displayedDivergencias\)/);
  assert.match(mobile, /groupDivergences\(openDivergencias\)/);
});

test('UI permissions distinguish E1/E2/E3 physical correction from identity reclassification', () => {
  assert.match(app, /canUseAppPermissionForUi\("stock\.physical_correction"\)/);
  assert.match(app, /canUseAppPermissionForUi\("map\.metadata\.edit"\)/);
  assert.match(desktop, /canReclassifyIdentity\?: boolean/);
  assert.match(mobile, /canReclassifyIdentity: boolean/);
  assert.match(desktop, /if \(!canReclassifyIdentidade/);
  assert.match(mobile, /if \(!canReclassifyIdentity/);
});

test('E1 RPC locks only the logical module and writes/deletes only the selected SKU row', () => {
  const sql = functionBody(migration, 'resolve_e1_sku_divergence_atomic', '-- Reclassificação de um auxiliar');
  assert.match(sql, /stock_address_lock_key\('1',v_module,''\)/);
  assert.match(sql, /lock_stock_address_key\(v_scope\)/);
  assert.match(sql, /E1_MODULE_SLOT_SET_CONFLICT/);
  assert.match(sql, /E1_MODULE_DIVERGENCE_SET_CONFLICT/);
  assert.match(sql, /p_physical_count_confirmed IS DISTINCT FROM TRUE/);
  assert.match(sql, /DELETE FROM public\.slots s WHERE s\.id=v_slot_id/);
  assert.match(sql, /UPDATE public\.slots s[\s\S]*?WHERE s\.id=v_slot_id/);
  assert.match(sql, /UPDATE public\.divergencias d[\s\S]*?WHERE d\.id = ANY\(p_target_divergence_ids\)/);
  assert.doesNotMatch(sql, /DELETE FROM public\.slots s WHERE public\.stock_address_lock_key/);
});

test('auxiliary reclassification preserves saldo and historical history.slot_id values', () => {
  const sql = functionBody(migration, 'reclassify_auxiliary_slot_identity_atomic', 'REVOKE ALL ON FUNCTION public.resolve_e1_sku_divergence_atomic');
  assert.match(sql, /UPDATE public\.slots s[\s\S]*?SET id=v_new_id, galpao=p_target_galpao, restricao=p_target_restricao/);
  assert.match(sql, /'saldo_preserved',v_current\.saldo/);
  assert.match(sql, /'slot_id',v_new_id/);
  assert.match(sql, /INSERT INTO public\.history/);
  assert.doesNotMatch(sql, /UPDATE public\.history/);
  assert.doesNotMatch(sql, /DELETE FROM public\.history/);
  assert.match(sql, /d\.slot_id=v_old_id/);
  assert.doesNotMatch(sql, /slot_id=v_new_id/);
});

test('metadata editor blocks restriction edits which disagree with immutable auxiliary ID suffixes', () => {
  const sql = functionBody(migration, 'update_slot_metadata_atomic', '-- Correção física E1');
  assert.match(sql, /AUXILIARY_IDENTITY_INCONSISTENT/);
  assert.match(sql, /lower\(btrim\(coalesce\(v_current\.restricao,''\)\)\) IS DISTINCT FROM v_encoded_restriction/);
  assert.match(sql, /IDENTITY_RECLASSIFICATION_REQUIRED/);
});

test('migration is additive and does not hardcode or mutate the two live divergence records', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.stock_divergence_corrections/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.resolve_e1_sku_divergence_atomic/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.resolve_e1_sku_divergence_atomic/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.reclassify_auxiliary_slot_identity_atomic/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.reclassify_auxiliary_slot_identity_atomic/);
  assert.doesNotMatch(migration, /DIV-ROW-8b467e45|DIV-ROW-e022b010|2-37-C2::ITEM::96201G|2-120-E1::ITEM::26201G/);
  assert.doesNotMatch(migration, /DROP TABLE|TRUNCATE|DELETE FROM public\.history|UPDATE public\.history/i);
});

test('auxiliary identity reclassification validates SKU evidence before closing linked divergences', () => {
  const sql = functionBody(migration, 'reclassify_auxiliary_slot_identity_atomic', 'REVOKE ALL ON FUNCTION public.resolve_e1_sku_divergence_atomic');
  assert.match(sql, /AUXILIARY_RECLASSIFICATION_DIVERGENCE_SKU_MISMATCH/);
  assert.match(sql, /AUXILIARY_RECLASSIFICATION_DIVERGENCE_IDS_INVALID/);
  assert.match(sql, /v_current_div\."refAtual"/);
  assert.match(sql, /v_current_div\."refNova"/);
  assert.match(sql, /regexp_matches\([\s\S]*?v_current_div\.observacao/);
  assert.match(sql, /WHERE d\.slot_id=v_old_id AND d\.estoque=v_stock AND d\.modulo=v_module/);
});

test('both new RPCs apply lock timeout before waiting on their logical stock scope lock', () => {
  const e1 = functionBody(migration, 'resolve_e1_sku_divergence_atomic', '-- Reclassificação de um auxiliar');
  const identity = functionBody(migration, 'reclassify_auxiliary_slot_identity_atomic', 'REVOKE ALL ON FUNCTION public.resolve_e1_sku_divergence_atomic');
  for (const sql of [e1, identity]) {
    assert.ok(sql.indexOf("set_config('lock_timeout','3000ms',true)") < sql.indexOf('PERFORM public.lock_stock_address_key(v_scope)'));
    assert.ok(sql.indexOf("set_config('statement_timeout','15000ms',true)") < sql.indexOf('PERFORM public.lock_stock_address_key(v_scope)'));
  }
});


test('E1 correction requires a deliberate physical-count confirmation in both UI variants and the RPC', () => {
  assert.match(desktop, /e1PhysicalCountConfirmed/);
  assert.match(desktop, /Confirmo que realizei a contagem física deste SKU/);
  assert.match(mobile, /e1PhysicalCountConfirmed/);
  assert.match(mobile, /Confirmo que realizei a contagem física deste SKU/);
  assert.match(app, /p_physical_count_confirmed: physicalCountConfirmed/);
  const sql = functionBody(migration, 'resolve_e1_sku_divergence_atomic', '-- Reclassificação de um auxiliar');
  assert.match(sql, /p_physical_count_confirmed boolean/);
  assert.match(sql, /p_physical_count_confirmed IS DISTINCT FROM TRUE/);
});

test('auxiliary reclassification permits in-place metadata normalization when target ID equals the old ID', () => {
  const sql = functionBody(migration, 'reclassify_auxiliary_slot_identity_atomic', 'REVOKE ALL ON FUNCTION public.resolve_e1_sku_divergence_atomic');
  assert.match(sql, /v_new_id := v_address_id\|\|'::ITEM::'\|\|v_sku\|\|'::'\|\|p_target_restricao/);
  assert.match(sql, /WHERE s\.id=v_new_id AND s\.id<>v_old_id/);
  assert.match(sql, /UPDATE public\.slots s[\s\S]*?SET id=v_new_id, galpao=p_target_galpao, restricao=p_target_restricao/);
});
