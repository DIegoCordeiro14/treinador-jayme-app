# 11 — Auditoria da atualização de peso (89 kg × 85 kg)

**Pergunta do usuário:** "o app mostra 89 kg, mas eu peso 85 kg" e "tem que fazer a bioimpedância de novo pra mexer nele".
**Resposta curta:** não é cache. É **precedência fixa da bioimpedância** em várias telas, somada a uma **jornada que leva ao formulário errado** e a uma **regra oculta** (só a bioimpedância recalcula a nutrição). Tudo abaixo foi verificado no código em `main@dd873e5`; nada foi executado com dados reais.

## 1. Onde o peso é gravado (fontes de escrita)

| Tabela | Quem grava | Arquivo:linha | Observação |
|---|---|---|---|
| `body_weight_logs` (peso, %G opcional, `log_date`) | Nutrição › aba Evolução › "Registrar Peso de Hoje" | `src/app/app/nutricao/page.tsx:252-271, 976, 1134-1166` | **Upsert por `user_id, log_date`**: uma pesagem por dia, a segunda sobrescreve. |
| `body_measurements` (peso, %G, circunferências; `date`) | Evolução › "Registrar Medidas" | `src/app/app/evolucao/page.tsx:379-397, 1153-1178` | Não envia `date`; vale `current_date` do banco (UTC). |
| `bioimpedance_data` (11 métricas + `measured_at`) | Evolução › "Registrar Bioimpedância" | `evolucao/page.tsx:472-533, 1180-1300` | Aceita só o peso (validação "pelo menos um valor", `src/lib/ui/bioimpedance-review.ts:88`). |
| `athlete_measurements` (unificada) | Só Central de Dados, ao resolver conflito | `src/app/api/measurements/confirm/route.ts:37-40` | Sem UI para peso comum. |
| `profiles.weight_kg` | Salvar Perfil (copia o canônico) | `src/app/app/perfil/page.tsx:301-302` | Fica velho até o próximo "Salvar". |
| Relógio / Health Connect | **Não existe** importação de peso | `src/lib/wearables/*` | `wearable_metrics` traz só FC, HRV, sono, prontidão, estresse. |

DDL de `body_weight_logs`, `bioimpedance_data` e `athlete_measurements` **não está versionado** no repositório (só `ALTER`s em `supabase/migrations/20261202_auditoria_metodologia_pendencias.sql:51-55`).

## 2. Onde o peso é lido (fontes de leitura) e qual regra cada uma usa

| Tela / consumidor | Fontes lidas | Regra de precedência | Arquivo:linha | Mostra 89 ou 85? |
|---|---|---|---|---|
| Início › card "Peso" | bio + measurements + weight_logs | Mais recente; empate → bio (inserida primeiro, sort estável) | `dashboard/page.tsx:112-125, 233` | 85 (se o manual for de outro dia) |
| Início › "Composição corporal" › Peso | **Só última bio** | Fixa | `dashboard/page.tsx:76-82, 251-260` | **89, sem data** |
| Evolução › cabeçalho "Peso" | `newestBio` **antes** de qualquer medida; **nunca lê `body_weight_logs`** | Fixa bio | `evolucao/page.tsx:610, 365-371` | **89** |
| Evolução › aba Peso (gráfico) | measurements + bio | Bio sobrescreve no mesmo dia | `evolucao/page.tsx:538-544` | Sem o ponto da Nutrição |
| Evolução › Projeções | bio + weight_logs | Bio sobrescreve no mesmo dia | `evolucao/page.tsx:147-167` | Depende do dia |
| Evolução › "E se…" (Digital Twin) | Última bio → perfil → 75 | Fixa bio | `api/twin-scenarios/route.ts:15, 30` | **89** |
| Nutrição › "Peso Atual" | weight_logs + bio | Bio sobrescreve no mesmo dia | `nutricao/page.tsx:305-312, 987` | 85 (se outro dia) |
| Perfil › "Peso atual" | `/api/body-state` (3 legadas, 120 dias; sem `athlete_measurements`) | Mais recente; diferença < 12 h → maior confiança (bio) | `perfil/page.tsx:257-266`; `canonical-body-state.ts:72-80` | 85 (se outro dia) |
| Perfil › Composição corporal | Última bio | Fixa | `perfil/page.tsx:185, 245-254` | **89** |
| Prompt do Coach | `canonicalWeight` | Recência; empate 12 h → confiança | `athlete-context.ts:385-387, 721` | 85, mas IMC/%G da bio antiga (`:603`) |
| Autopilot / metas | Tendência robusta **só de `body_weight_logs`** | Theil–Sen, mínimo de pesagens | `api/autopilot/route.ts:189-196` | Ignora Medidas |
| Central de Dados | legado + `athlete_measurements` | Recência; empate → ranking de fonte | `current-snapshot/route.ts:27-30`; `metric-catalog.ts:48` | 85 marcado "fora da faixa" |

**Quatro séries de peso diferentes** coexistem na mesma área do app: Evolução (measurements+bio), Projeções/Nutrição (weight_logs+bio), Autopilot (só weight_logs), Twin (só bio).

## 3. A jornada "Atualizar peso" hoje

| Passo | Tela | Toques acumulados | Evidência |
|---|---|---|---|
| 1 | Início → "Mais" | 1 | `bottom-nav.tsx:48-52` |
| 2 | "Perfil" | 2 | `nav-config.ts:38` |
| 3 | Aba Básico › campo "Peso" só leitura › link **"Atualizar peso"** | 3 | `perfil/page.tsx:533-543` |
| 4 | Abre `/app/evolucao` na aba **Bioimpedância** (sem parâmetro de aba) | 3 | `evolucao/page.tsx:301` |
| 5 | "Registrar" abre **"Registrar Bioimpedância"** (11 campos, data, aparelho, jejum) | 4 | `evolucao/page.tsx:601, 1239-1279` |
| 6 | Digitar peso, salvar | 5 + digitação | grava `bioimpedance_data` |

Caminhos alternativos (não sinalizados): Evolução › aba Peso/Medidas › Registrar › Salvar (4 toques, grava `body_measurements`, **não recalcula nutrição**); Mais › Nutrição › aba Evolução › "Registrar Peso de Hoje" › Salvar (5 toques, grava `body_weight_logs`, **não recalcula nutrição**). Só o caminho da bioimpedância chama `/api/generate-nutrition` (`evolucao/page.tsx:513-528`).

**Conclusão:** a frase do usuário descreve exatamente o comportamento do app. Ele não está confuso; o app está.

## 4. Causa raiz do 89 × 85, em ordem de probabilidade

1. **Precedência fixa da bio na Evolução** (`evolucao/page.tsx:610`) e no card "Composição corporal" do Início (`dashboard/page.tsx:258`). **Defeito.** Reproduz com qualquer bio antiga + pesagem manual nova.
2. **Pesagem da Nutrição invisível na Evolução**: a tela nem consulta `body_weight_logs` (`:365-371`, `:538-544`). **Defeito.**
3. **Empate no mesmo dia favorece a bio** em todos os resolvedores (`measurement-resolver.ts:113-116`, `metric-catalog.ts:48`, `canonical-body-state.ts:78-79`, `dashboard/page.tsx:120-124`). As datas são só dia, sem hora. Se a bio de 89 e o manual de 85 caíram no mesmo dia, **89 vence em todas as telas**. **Precedência por desenho, sem hora.**
4. **TMB da bio sem prazo de validade** (`nutrition-autopilot.ts:166-169`): com `basal_metabolic_rate_kcal` presente, a TMB vem da bio e o peso novo quase não mexe nas calorias. Katch-McArdle aplica a %G antiga ao peso novo (`:171`). **Regra ausente.**
5. **Quebra de tendência congela a meta**: 4 kg em menos de ~3,3 dias ultrapassa o limite (3 kg + 0,3 kg/dia, `trend-break.ts:32, 53`). O 85 fica "suspect", o autopilot mantém a meta antiga (`autopilot/route.ts:393` → `nutrition-target-stability.ts:141-146`) e a Central de Dados mostra "Peso com valor fora da faixa esperada (85kg)", crítico, **sem botão para confirmar** (`data-quality-engine.ts:57`; botões só para conflitos, `dados/page.tsx:119`). **Falta de ação de recuperação.**
6. **Cache: improvável.** `getJSON` expira em 30 s e é limpo por `athlete-event` (`fetch-cache.ts:10-24`); o dashboard é `force-dynamic` (`dashboard/page.tsx:45`). O cache de 30 min de `/api/athlete-state` (`athlete-state/route.ts:9`) nunca é invalidado ao salvar peso, mas afeta tendência e projeções, não o número exibido.
7. **AthleteState:** consome `canonicalWeight`, ou seja, recência. Não é a origem do 89, mas herda IMC e %G da bio antiga.

## 5. Independência das métricas corporais (Bloco 25)

| Métrica | Atualizável sozinha? | Por onde | O app inventa valor? |
|---|---|---|---|
| Peso | Sim | Nutrição, Medidas, Bio | Não na gravação. Na leitura, Katch-McArdle mistura %G antiga com peso novo. |
| % gordura | Sim (opcional) | Nutrição, Medidas, Bio | Projeções estimam massa magra a partir da %G (`evolucao/page.tsx:155`). |
| Circunferências | Sim | Só Medidas | Não entram no hub (`athlete-metrics-collector.ts:98-101`). |
| Massa muscular / água | Só pela bio | Bio | — |
| Altura | Só Perfil | Perfil | Não é métrica do catálogo. |

Datas e fontes aparecem só em parte: Evolução (`:610`), Início card Peso (`:175-182`), Perfil (`:538`), Central de Dados. **Não aparecem** na Nutrição (`:987`) nem no card "Composição corporal".

## 6. Proposta: peso em ≤ 3 interações, sem bioimpedância

### 6.1 Jornada proposta

| Passo | Interação | Tela |
|---|---|---|
| 1 | Tocar no card **"Peso"** do Início (vira clicável) ou em **"+" › Registrar peso** na central de ações | Início |
| 2 | Digitar o peso (campo único, teclado numérico, data = hoje, hora = agora, "ajustar data" recolhido) | Folha inferior "Registrar peso" |
| 3 | **Salvar** | Toast "Peso registrado: 85,0 kg · hoje 08:12" com **Desfazer** |

Também acessível por: Perfil › "Atualizar peso" (passa a abrir a mesma folha, não a Evolução); Evolução › "Registrar" (menu: Peso / Medidas / Bioimpedância, com Peso em primeiro); Nutrição › botão "Peso" existente; Coach ("atualizar meu peso para 85" → ação `log_weight` pelo portão de confirmação).

### 6.2 O que a folha mostra depois de salvar (feedback imediato)

- Card "Peso" do Início atualizado na hora com "85,0 kg · hoje · registro manual".
- Cabeçalho da Evolução atualizado.
- Linha "Composição corporal: bioimpedância de 12/10 (89,0 kg na época)". A bio deixa de se passar por peso atual.
- Se a diferença disparar quebra de tendência: aviso **dentro da folha** "Diferença de 4 kg em 3 dias. Está correto?" com **Confirmar** / **Corrigir**. Confirmar grava a aceitação e libera o recálculo.
- Se houver plano nutricional ativo: "Recalcular metas com o peso novo?" → pré-visualização (meta atual × nova) → **Aplicar** (passa pelo mesmo portão de confirmação já existente em `pendingTargets`).

### 6.3 Regras de dados a decidir (precisam de aprovação; não implementar nesta etapa)

| Decisão | Opção recomendada | Alternativa | Impacto |
|---|---|---|---|
| Fonte de verdade para **escrita** de peso | `athlete_measurements` (já unificada, já lida pelo hub) com `measured_at` com hora | Manter `body_weight_logs` e adicionar hora | Migração de leitura nas 4 telas legadas |
| Precedência | **Mais recente por data e hora**, independentemente da fonte; empate real (< 1 min) → bio | Manter bio > manual no mesmo dia | Resolve o caso 89 × 85 no mesmo dia |
| Validade da bio para TMB/%G | Bio com mais de **N dias** (sugestão: 45) ou peso divergindo > 3 % → TMB recalculada por fórmula com o peso novo, e aviso "composição corporal desatualizada" | Não expirar; só avisar | Mexe em `nutrition-autopilot.ts:166-172`: **motor**, exige aprovação |
| Peso manual recalcula nutrição? | Sim, via `pendingTargets` + confirmação do usuário (sem aplicar sozinho) | Não recalcular | Mexe em `/api/autopilot`: exige aprovação |
| Upsert por dia em `body_weight_logs` | Trocar por insert com hora (histórico intacto, como diz a Central de Dados) | Manter | Contradição atual com "Nada é sobrescrito" (`dados/page.tsx:87`) |
| Quebra de tendência | Ação "Confirmar que está correto" na própria folha e na Central de Dados | Só na Central | Hoje não há como sair do estado "suspect" |

### 6.4 O que NÃO muda

Fórmulas de TMB/TDEE, Theil–Sen, limites de quebra de tendência, Katch-McArdle, lógica do Autopilot, RLS, tabelas existentes. A proposta muda **onde** o peso é lido, **como** é apresentado e **quando** o usuário confirma, não os cálculos.

## 7. Correções pontuais (defeitos, independentes da reformulação)

| # | Defeito | Arquivo | Correção mínima |
|---|---|---|---|
| D1 | Evolução ignora `body_weight_logs` e dá precedência fixa à bio | `evolucao/page.tsx:365-371, 538-544, 610` | Ler as 3 fontes e aplicar `canonicalWeight`; mostrar fonte e data |
| D2 | Card "Composição corporal" mostra peso da bio sem data | `dashboard/page.tsx:251-260` | Rotular "peso na bioimpedância de dd/mm"; não chamar de "Peso" |
| D3 | "Atualizar peso" abre bioimpedância | `perfil/page.tsx:540-542`; `evolucao/page.tsx:301, 601` | Abrir folha de peso (ou `?tab=peso`) |
| D4 | Confirmar na Central grava onde as telas não leem | `measurements/confirm/route.ts:37`; `body-state/route.ts:22-28`; `dashboard/page.tsx:112-116` | Incluir `athlete_measurements` nas leituras |
| D5 | Projeções mostram taxa ×2 rotulada "kg/semana" | `evolucao/page.tsx:165, 190, 260-261` | Remover o ×2 ou corrigir o rótulo |
| D6 | Twin chama massa muscular esquelética de `leanKg` | `twin-scenarios/route.ts:32` | Renomear e rotular |
| D7 | `current-snapshot` e `athlete-context` usam `weight_kg` sem selecionar a coluna | `current-snapshot/route.ts:24, 29`; `athlete-context.ts:255, 386` | Adicionar a coluna ao select |
| D8 | Cache de 30 min de `/api/athlete-state` não invalida ao salvar peso | `athlete-state/route.ts:9`; `useAthleteState.ts:19` | Chamar `invalidate()` em `WEIGHT_UPDATED` |
| D9 | Realtime não assina `body_measurements` | `realtime-sync.ts:17-21` | Adicionar a tabela |
| D10 | `body_measurements.date` usa `current_date` UTC | `evolucao/page.tsx:382` | Enviar a data local |
| D11 | `CanonicalBodyCard` (fonte + confiança) pronto e não usado | `canonical-body-card.tsx:27` | Usar no Início e na Evolução |

## 8. Perguntas de verificação em runtime (antes de corrigir)

1. Qual é a data da última bioimpedância e da pesagem de 85 kg do usuário que reportou? Se forem o mesmo dia, confirma a causa 3; se diferentes, confirma a 1.
2. O card "Peso" do Início mostrava 85 enquanto "Composição corporal" mostrava 89? Isso confirma a dupla verdade na mesma tela.
3. A Central de Dados exibe "fora da faixa esperada (85kg)"? Confirma a causa 5.
