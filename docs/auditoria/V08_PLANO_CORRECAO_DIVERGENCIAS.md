# V08 — Correção de divergências por identidade E1/E2/E3

**Status:** pacote de desenvolvimento para revisão e validação local.  
**Base:** Endereçamento V07 aprovado pelo usuário.  
**Produção:** nenhuma escrita, migration, alteração de permissão ou deploy foi executado nesta etapa.

## 1. Objetivo e limites

Unificar a experiência de correção na aba **Divergências**, mantendo mecanismos de persistência diferentes conforme o modelo físico:

- **E1:** correção por `estoque + módulo + SKU`. O operador confirma a contagem física em peças; somente a linha canônica daquele SKU é alterada ou removida. Os demais SKUs do módulo são usados apenas como snapshot de concorrência e nunca são escritos por essa operação.
- **E2/E3:** manter a correção física do endereço completo (`estoque + módulo + posição`) e acrescentar a reclassificação de identidade para auxiliar cujo sufixo de ID não corresponda aos metadados atuais.

A interface é única; as RPCs e validações são separadas. Não é permitido resolver E1 zerando o módulo inteiro, nem resolver E2/E3 alterando um único auxiliar sem validar o endereço e as divergências vinculadas.

## 2. Regras da correção E1

1. A divergência precisa ser E1 e confirmar exatamente um SKU. Referências ambíguas ou divergência que mencione outro SKU são bloqueadas.
2. O formulário recebe o saldo físico contado, inteiro e não negativo, e exige uma confirmação explícita de que a contagem foi realizada.
3. A operação carrega o conjunto completo de slots e divergências abertas do módulo. Leitura parcial, cache ou paginação incompleta bloqueia a correção.
4. A transação usa o mesmo lock lógico do módulo E1 (`stock_address_lock_key('1', módulo, '')`) empregado pelas mutações de estoque.
5. A RPC compara os snapshots completos sob lock e só atualiza/remove o ID canônico `1-módulo-SKU`.
6. Saldo zero remove apenas a linha do SKU selecionado. Não remove os outros SKUs do módulo.
7. O histórico anterior é append-only. A correção acrescenta evento com saldo anterior/final, quantidade da diferença, responsável, data/hora e `correcaoId`.
8. Somente as divergências abertas que confirmam o mesmo SKU são encerradas. IDs repetidos, referências conflitantes ou alteração concorrente bloqueiam a transação inteira.
9. Se o SKU não possui slot e a contagem física é positiva, Galpão, Restrição e Chacote precisam ser informados; Galpão 12 exige Autorização.

## 3. Regras de reclassificação E2/E3

1. Exclusiva para auxiliar canônico `estoque-módulo-posição::ITEM::SKU::restrição`.
2. Confere o ID antigo, SKU, saldo, metadados e snapshot de divergências vinculadas.
3. A nova identidade é construída com o SKU atual e a restrição escolhida. Galpão 12 exige Autorização.
4. Confere conflito de ID de destino e duplicidade de SKU/restrição no endereço.
5. Usa o lock do endereço E2/E3 e timeouts curtos.
6. Atualiza o ID e os metadados na mesma transação, sem alterar o saldo.
7. Insere evento de auditoria com quantidade zero e saldo anterior igual ao saldo final. Não reescreve nem exclui `history` anterior.
8. Fecha somente divergências abertas vinculadas ao ID antigo, ao mesmo endereço e com evidência de SKU compatível. O `slot_id` das divergências encerradas permanece como referência histórica ao ID antigo.
9. Permite normalizar metadados de volta ao sufixo já codificado no ID (nesse caso, o ID não muda e não é tratado como colisão consigo mesmo).

## 4. Proteção do editor de metadados

`update_slot_metadata_atomic` passa a rejeitar edição de auxiliar E2/E3 quando o ID não é canônico, SKU/sufixo não confere, o metadado atual já diverge do ID, ou a nova restrição muda a identidade codificada. O usuário é direcionado à operação de Reclassificar identidade na aba Divergências.

Metadados comuns continuam editáveis quando a identidade é consistente. A correção não altera as regras de Galpão 3/12 nem o requisito de Autorização no Galpão 12.

## 5. Agrupamento na aba Divergências

- E1: módulo + SKU confirmado.
- E2/E3: estoque + módulo + posição física.
- Divergências E1 ambíguas ficam separadas e não são consolidadas automaticamente.
- Um quadro de identidades inconsistentes é calculado a partir dos próprios slots, permitindo localizar auxiliares inconsistentes mesmo que ainda não tenham gerado divergência aberta.

## 6. Casos reais identificados na leitura de produção

A consulta foi somente leitura. Os valores abaixo precisam ser reconfirmados visualmente na aplicação antes de qualquer operação real.

### Caso A — E2 / M37 / C2 / SKU 96201G

- Saldo atual consultado: **672 peças**.
- Galpão/Restrição atuais: **12 / Autorização** (confirmados pelo usuário).
- ID armazenado: `2-37-C2::ITEM::96201G::teste`.
- ID esperado para a classificação confirmada: `2-37-C2::ITEM::96201G::autorizacao`.
- Divergências abertas consultadas:
  - `DIV-ROW-8b467e45-dc29-4b9b-8586-bf3362067dd0-1FOAVXV` (movimento tentado: -30).
  - `DIV-ROW-e022b010-576c-4364-a8d2-1bf6d670ae58-QAJMS5` (movimento tentado: -672).
- A reclassificação deve preservar 672 peças e encerrar somente essas divergências se, na execução, os snapshots e as evidências de SKU ainda corresponderem.

### Caso B — E2 / M120 / E1 / SKU 26201G

- Saldo atual consultado: **10 peças**.
- Galpão/Restrição atuais: **12 / Autorização** (confirmados pelo usuário).
- ID armazenado: `2-120-E1::ITEM::26201G::outra`.
- ID esperado: `2-120-E1::ITEM::26201G::autorizacao`.
- Não havia divergência aberta vinculada a este slot na consulta realizada.
- A reclassificação deve preservar 10 peças e gerar auditoria; não há divergência aberta a encerrar.

**Importante:** a V08 não contém IDs reais hardcoded em SQL e não altera esses dois registros automaticamente. Eles aparecem aqui somente como roteiro de conferência após a aprovação e aplicação controlada do backend.

## 7. Arquivos V08

### Arquivos existentes substituídos

- `src/App.tsx`
- `src/components/DivergenciasPanel.tsx`
- `src/components/mobile/MobileShell.tsx`

### Arquivos novos

- `src/lib/divergenceGrouping.ts`
- `src/lib/e1SkuDivergenceCorrection.ts`
- `src/lib/auxiliaryIdentityReclassification.ts`
- `tests/auxiliary-identity-reclassification.test.mjs`
- `tests/divergence-grouping.test.mjs`
- `tests/e1-sku-divergence-correction.test.mjs`
- `tests/v08-divergence-correction-contract.test.mjs`

### SQL candidato (não é migration ativa)

- `docs/sql/v08-candidate/V08_LOCAL_ONLY_CANDIDATE.sql`

O SQL foi mantido fora de `supabase/migrations` deliberadamente: o CLI do Supabase não deve descobrir/aplicar este candidato automaticamente. Ele cria a tabela privada de auditoria e as RPCs dedicadas, além de reforçar a função de edição de metadados.

## 8. Validações e limitações

Executado nesta cópia do projeto:

- `npm run lint`: aprovado (`tsc --noEmit`).
- `npm test`: **393/393 testes aprovados**.
- Testes específicos cobrem agrupamento E1/E2/E3, SKU ambíguo, contagem física obrigatória, correção individual, saldo zero por SKU, ID de destino, preservação do saldo, não reescrita do histórico, evidência de SKU nas divergências, confirmação de contagem e bloqueio de metadados inconsistentes.

Não foi possível executar `npm run build` de forma confiável neste ambiente: `node_modules` veio de Windows e o executor é Linux; o binário opcional `@rollup/rollup-linux-x64-gnu` não está disponível. O build precisa ser confirmado no Windows.

**Limitação importante do SQL:** não há PostgreSQL/`psql` local disponível neste ambiente. O SQL candidato foi revisado estaticamente e coberto por testes de contrato, mas não foi executado em uma instância PostgreSQL local. Por isso, esta V08 não está aprovada para produção. A etapa seguinte é executar a candidata em banco local de teste, validar rollback, concorrência, grants e as duas reclassificações com fixtures sintéticos; somente depois deve ser preparada uma migration de produção para revisão e aprovação separada.

## 9. Restrições de segurança

- Nenhum DML, DDL, migration, alteração de permissão ou deploy em produção foi executado durante esta etapa.
- Não aplicar `V08_LOCAL_ONLY_CANDIDATE.sql` no Supabase de produção.
- Não usar SQL manual para alterar saldo, ID, `history.slot_id` ou status das duas divergências reais.
- Não apagar divergências no banco para limpar a tela.
- Não publicar o frontend antes de a RPC estar instalada e validada no ambiente de homologação/local correspondente.
