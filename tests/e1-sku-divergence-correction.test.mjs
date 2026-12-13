import test from 'node:test';
import assert from 'node:assert/strict';
import { buildE1SkuDivergenceCorrectionPlan, E1SkuCorrectionPlanError } from '../src/lib/e1SkuDivergenceCorrection.ts';

const slot = (overrides = {}) => ({
  id: '1-14-146', estoque: '1', modulo: '14', posicao: '', referencia: '146',
  descricao: 'SHAPE - XÍC CHÁ BASIC', saldo: 290, dataChacote: '01/10/2026',
  ultimaData: '2026-12-01', ultimaHora: '10:00', ultimoResponsavel: 'Operador',
  galpao: '3', restricao: 'nenhuma', observacao: '', ...overrides,
});
const div = (overrides = {}) => ({
  id: 'DIV-1', dataDivergencia: '2026-12-13', tipoDivergencia: 'Saldo Insuficiente',
  estoque: '1', modulo: '14', posicao: '', refAtual: '146', refNova: '146',
  saldoAntes: 290, movimentacao: -30, saldoFinal: 290, responsavel: 'Operador',
  status: 'Aberta', observacao: 'Tentativa de saída do item 146', restricao: 'nenhuma', ...overrides,
});
const base = (overrides = {}) => ({
  divergence: div(), moduleSlots: [slot()], moduleDivergences: [div()],
  products: [{ referencia: '146', descricao: 'SHAPE - XÍC CHÁ BASIC' }],
  sku: '146', physicalBalance: 260, physicalCountConfirmed: true, correctionId: 'c834b9b0-6d2b-4c33-a17a-17c21e0b0d93',
  operator: 'Matheus', date: '2026-12-13', time: '17:00', observation: 'Contagem física',
  ...overrides,
});

function expectCode(fn, code) {
  assert.throws(fn, error => error instanceof E1SkuCorrectionPlanError && error.code === code);
}

test('E1 correction calculates only the selected SKU delta and preserves other module rows', () => {
  const other = slot({ id: '1-14-713', referencia: '713', descricao: 'SHAPE - CANECA ROMA', saldo: 400 });
  const plan = buildE1SkuDivergenceCorrectionPlan(base({ moduleSlots: [slot(), other] }));
  assert.equal(plan.modulo, '14');
  assert.equal(plan.sku, '146');
  assert.equal(plan.saldoAnterior, 290);
  assert.equal(plan.physicalBalance, 260);
  assert.equal(plan.delta, -30);
  assert.equal(plan.finalSlot.saldo, 260);
  assert.equal(plan.expectedModuleSlots.length, 2);
  assert.equal(plan.targetDivergenceIds.length, 1);
  assert.equal(plan.history.tipo, 'Saída');
  assert.equal(plan.history.quantidade, 30);
  assert.equal(plan.history.saldoAnterior, 290);
  assert.equal(plan.history.saldoFinal, 260);
  assert.equal(plan.history.slotId, '1-14-146');
  assert.equal(plan.correctedDivergences[0].correcaoId, plan.correctionId);
});

test('missing E1 SKU can be created only with explicit warehouse and restriction metadata', () => {
  const plan = buildE1SkuDivergenceCorrectionPlan(base({
    moduleSlots: [],
    moduleDivergences: [div({ refAtual: 'Vazio', refNova: '', observacao: 'Tentativa de saída do item 713' })],
    divergence: div({ refAtual: 'Vazio', refNova: '', observacao: 'Tentativa de saída do item 713' }),
    products: [{ referencia: '713', descricao: 'SHAPE - CANECA ROMA' }],
    sku: '713', physicalBalance: 120,
    metadataForNewSlot: { galpao: '12', restricao: 'autorizacao', dataChacote: '10/12/2026' },
  }));
  assert.equal(plan.existingSlot, null);
  assert.equal(plan.finalSlot.id, '1-14-713');
  assert.equal(plan.finalSlot.saldo, 120);
  assert.equal(plan.finalSlot.galpao, '12');
  assert.equal(plan.finalSlot.restricao, 'autorizacao');
  assert.equal(plan.history.tipo, 'Entrada');
  assert.equal(plan.history.saldoAnterior, 0);
});

test('E1 zero correction removes only the selected SKU row and records its exit', () => {
  const plan = buildE1SkuDivergenceCorrectionPlan(base({ physicalBalance: 0 }));
  assert.equal(plan.finalSlot, null);
  assert.equal(plan.history.tipo, 'Saída');
  assert.equal(plan.history.quantidade, 290);
  assert.equal(plan.history.saldoFinal, 0);
});

test('E1 unchanged physical balance records a physical count event rather than a fake movement', () => {
  const plan = buildE1SkuDivergenceCorrectionPlan(base({ physicalBalance: 290 }));
  assert.equal(plan.delta, 0);
  assert.equal(plan.history.tipo, 'Conferência');
  assert.equal(plan.history.quantidade, 0);
});

test('E1 missing SKU with positive physical count cannot be created without explicit metadata', () => {
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({ moduleSlots: [], physicalBalance: 20 })), 'NEW_E1_METADATA_REQUIRED');
});

test('Galpão 12 cannot be created with a non-authorized restriction', () => {
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({
    moduleSlots: [], physicalBalance: 20,
    metadataForNewSlot: { galpao: '12', restricao: 'teste', dataChacote: '' },
  })), 'GALPAO_RESTRICTION_MISMATCH');
});

test('E1 correction rejects invalid, unknown and ambiguous SKU inputs', () => {
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({ sku: 'VAZIO' })), 'INVALID_SKU');
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({ sku: '99999' })), 'UNKNOWN_SKU');
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({
    divergence: div({ refAtual: '146', refNova: '713' }),
    moduleDivergences: [div({ refAtual: '146', refNova: '713' })],
    sku: '146',
  })), 'DIVERGENCE_SKU_NOT_CONFIRMED');
});

test('E1 correction rejects duplicate or noncanonical slot identities', () => {
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({ moduleSlots: [slot(), slot({ id: '1-14-146-copy' })] })), 'DUPLICATE_E1_SKU');
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({ moduleSlots: [slot({ id: '1-14-0146' })] })), 'E1_SLOT_IDENTITY_MISMATCH');
});

test('one E1 SKU correction closes both matching divergences but leaves another SKU in the same module open', () => {
  const first = div({ id: 'DIV-M37-A', modulo: '37', refAtual: '96201G', refNova: '96201G', observacao: 'Movimento bloqueado para item 96201G.' });
  const second = div({ id: 'DIV-M37-B', modulo: '37', refAtual: 'Vazio', refNova: '', observacao: 'Não existe o item 96201G na rua.' });
  const unrelated = div({ id: 'DIV-M37-C', modulo: '37', refAtual: '713', refNova: '713', observacao: 'Saldo divergente item 713.' });
  const plan = buildE1SkuDivergenceCorrectionPlan(base({
    divergence: first,
    moduleSlots: [slot({ modulo: '37', id: '1-37-96201G', referencia: '96201G', saldo: 672 }), slot({ modulo: '37', id: '1-37-713', referencia: '713', saldo: 400 })],
    moduleDivergences: [first, second, unrelated],
    products: [
      { referencia: '96201G', descricao: 'SHAPE - RASO' },
      { referencia: '713', descricao: 'SHAPE - CANECA ROMA' },
    ],
    sku: '96201G',
    physicalBalance: 642,
  }));
  assert.deepEqual(plan.targetDivergenceIds.sort(), ['DIV-M37-A', 'DIV-M37-B']);
  assert.equal(plan.expectedOpenModuleDivergences.length, 3);
  assert.equal(plan.correctedDivergences.length, 2);
  assert.ok(!plan.correctedDivergences.some(item => item.id === 'DIV-M37-C'));
  assert.equal(plan.expectedModuleSlots.length, 2);
  assert.equal(plan.finalSlot.saldo, 642);
  assert.equal(plan.delta, -30);
});

test('E1 physical correction rejects a current Galpão 12 row with invalid restriction metadata', () => {
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({
    moduleSlots: [slot({ galpao: '12', restricao: 'teste' })],
  })), 'EXISTING_E1_GALPAO_RESTRICTION_MISMATCH');
});


test('E1 correction refuses an ambiguous duplicate product catalog reference', () => {
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({
    products: [
      { referencia: '146', descricao: 'Descrição A' },
      { referencia: '146', descricao: 'Descrição B' },
    ],
  })), 'AMBIGUOUS_SKU_CATALOG');
});


test('E1 correction requires an explicit physical-count confirmation even when a numeric balance is typed', () => {
  expectCode(() => buildE1SkuDivergenceCorrectionPlan(base({ physicalCountConfirmed: false })), 'PHYSICAL_COUNT_CONFIRMATION_REQUIRED');
});
