import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuxiliaryIdentityReclassificationPlan,
  AuxiliaryIdentityReclassificationError,
} from '../src/lib/auxiliaryIdentityReclassification.ts';

const slot = (overrides = {}) => ({
  id: '2-37-C2::ITEM::96201G::teste',
  estoque: '2',
  modulo: '37',
  posicao: 'C2',
  referencia: '96201G',
  descricao: 'SHAPE - RASO',
  saldo: 672,
  dataChacote: '26/05/2025',
  ultimaData: '2026-10-10',
  ultimaHora: '12:34',
  ultimoResponsavel: 'Karl Staiger',
  galpao: '12',
  restricao: 'autorizacao',
  observacao: 'Rodrigo',
  ...overrides,
});

function expectCode(fn, code) {
  assert.throws(fn, error => error instanceof AuxiliaryIdentityReclassificationError && error.code === code);
}

test('E2 M37 C2 reclassification changes only the auxiliary identity and preserves 672 pieces', () => {
  const original = slot();
  const plan = buildAuxiliaryIdentityReclassificationPlan({
    slot: original,
    targetGalpao: '12',
    targetRestricao: 'autorizacao',
  });
  assert.equal(plan.oldId, '2-37-C2::ITEM::96201G::teste');
  assert.equal(plan.newId, '2-37-C2::ITEM::96201G::autorizacao');
  assert.equal(plan.encodedRestriction, 'teste');
  assert.equal(plan.storedRestriction, 'autorizacao');
  assert.equal(plan.preservedBalance, 672);
  assert.equal(plan.slotAfter.saldo, 672);
  assert.equal(plan.slotAfter.galpao, '12');
  assert.equal(plan.slotAfter.restricao, 'autorizacao');
  assert.equal(plan.slotAfter.referencia, '96201G');
  assert.equal(original.id, '2-37-C2::ITEM::96201G::teste');
});

test('E2 M120 E1 reclassification supports legacy restriction outra to authorization', () => {
  const plan = buildAuxiliaryIdentityReclassificationPlan({
    slot: slot({
      id: '2-120-E1::ITEM::26201G::outra',
      modulo: '120',
      posicao: 'E1',
      referencia: '26201G',
      saldo: 10,
      galpao: '12',
      restricao: 'autorizacao',
    }),
    targetGalpao: '12',
    targetRestricao: 'autorizacao',
  });
  assert.equal(plan.newId, '2-120-E1::ITEM::26201G::autorizacao');
  assert.equal(plan.preservedBalance, 10);
});

test('reclassification rejects E1 and non-auxiliary base slots', () => {
  expectCode(() => buildAuxiliaryIdentityReclassificationPlan({
    slot: slot({ id: '1-37-96201G', estoque: '1', modulo: '37', posicao: '', galpao: '3', restricao: 'nenhuma' }),
    targetGalpao: '3', targetRestricao: 'nenhuma',
  }), 'E2_E3_ONLY');
  expectCode(() => buildAuxiliaryIdentityReclassificationPlan({
    slot: slot({ id: '2-37-C2' }), targetGalpao: '12', targetRestricao: 'autorizacao',
  }), 'NON_CANONICAL_AUXILIARY_ID');
});

test('reclassification rejects SKU, balance and restriction suffix inconsistencies', () => {
  expectCode(() => buildAuxiliaryIdentityReclassificationPlan({
    slot: slot({ referencia: '99999' }), targetGalpao: '12', targetRestricao: 'autorizacao',
  }), 'AUXILIARY_ID_SUFFIX_INVALID');
  expectCode(() => buildAuxiliaryIdentityReclassificationPlan({
    slot: slot({ saldo: -1 }), targetGalpao: '12', targetRestricao: 'autorizacao',
  }), 'INVALID_SLOT_IDENTITY');
  expectCode(() => buildAuxiliaryIdentityReclassificationPlan({
    slot: slot({ restricao: 'teste' }), targetGalpao: '3', targetRestricao: 'teste',
  }), 'NO_RESTRICTION_MISMATCH');
});

test('Galpão 12 requires authorization and the selected restriction defines the new identity', () => {
  expectCode(() => buildAuxiliaryIdentityReclassificationPlan({
    slot: slot(), targetGalpao: '12', targetRestricao: 'teste',
  }), 'WAREHOUSE_RESTRICTION_MISMATCH');
  const plan = buildAuxiliaryIdentityReclassificationPlan({
    slot: slot(), targetGalpao: '3', targetRestricao: 'outra',
  });
  assert.equal(plan.newId, '2-37-C2::ITEM::96201G::outra');
  assert.equal(plan.slotAfter.saldo, 672);
});

test('reclassification only closes divergences whose address, old slot ID and SKU evidence match the selected row', async () => {
  const { assertAuxiliaryReclassificationDivergencesMatchSlot } = await import('../src/lib/auxiliaryIdentityReclassification.ts');
  const original = slot();
  const matching = [
    {
      id: 'DIV-M37-A', estoque: '2', modulo: '37', posicao: 'C2', status: 'Aberta',
      slotId: original.id, refAtual: '96201G', refNova: '96201G', observacao: 'Saída bloqueada SKU 96201G',
    },
    {
      id: 'DIV-M37-B', estoque: '2', modulo: '37', posicao: 'C2', status: 'Aberta',
      slotId: original.id, refAtual: 'Vazio', refNova: '', observacao: 'Não existe o item 96201G.',
    },
  ];
  assert.doesNotThrow(() => assertAuxiliaryReclassificationDivergencesMatchSlot(matching, original));
  assert.throws(
    () => assertAuxiliaryReclassificationDivergencesMatchSlot([
      ...matching,
      { ...matching[0], id: 'DIV-WRONG-SKU', refAtual: '713', refNova: '713' },
    ], original),
    /diferente do SKU|menciona outro SKU/,
  );
  assert.throws(
    () => assertAuxiliaryReclassificationDivergencesMatchSlot([
      { ...matching[0], slotId: '2-37-C2::ITEM::713::teste' },
    ], original),
    /não pertence exatamente/,
  );
});

test('reclassification can restore metadata to the restriction already encoded in the original ID', () => {
  const plan = buildAuxiliaryIdentityReclassificationPlan({
    slot: slot({ galpao: '3', restricao: 'autorizacao' }),
    targetGalpao: '3', targetRestricao: 'teste',
  });
  assert.equal(plan.newId, plan.oldId);
  assert.equal(plan.slotAfter.restricao, 'teste');
  assert.equal(plan.preservedBalance, 672);
});
