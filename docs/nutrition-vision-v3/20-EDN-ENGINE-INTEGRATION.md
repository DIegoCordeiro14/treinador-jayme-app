# 20 — Integração com os motores EDN (Autopilot, Data Hub, AthleteState V2, Coach IA, treino/cardio)

## Como a nutrição entra hoje (verificado)

| Consumidor | Lê de `food_logs` | Usa `confidence`/`source`? | Observação |
|---|---|---|---|
| `athlete-metrics-collector.ts:67-95` → `CurrentAthleteSnapshot` | soma do dia (data UTC) | **não**; emite `source:'nutrition'` sem `confidence` → `sourceConfidenceFor` devolve `'high'` sempre | foto estimada vira alta confiança |
| `athlete-360` → `AthleteState V2` (`nutritionToday`, `adherence.nutrition`) | dia UTC; `loggedDays/14` | não | `adherence.nutrition` é **score de dias registrados**, não aderência à meta |
| `/api/autopilot` | `log_date` → `loggedDays`, aderência (≥ 5 dias) | não | ingestão só bloqueia ajustes (NU-09) |
| `/api/nutrition/calibration` | média por dia com qualquer registro | não | dia parcial puxa média para baixo; display-only |
| `athlete-context.ts` → Coach | 14 d; `daysLogged = Set(logged_at)` (**timestamps**) | não | Coach vê aderência inflada; só médias no prompt |
| `evolution/progress/score-history` | dias com registro | não | |
| `nutricao/page`, `dashboard` | data local | não | diverge do Hub após 21h BRT |

Guardas que já protegem metas: `nutrition-target-stability.ts` (deadband 75 kcal/3 %, 14 d, passo limitado, piso TMB, `weight_unconfirmed` bloqueia), `nutrition-decision-engine.ts` (confiança < 0,35 ou < 10 d → `insufficient_data`), calibração exige ≥ 10 dias, span ≥ 14, logging ≥ 0,6. **Uma refeição ou um dia não move meta.** Preservar.

## Proposta de integração (sem alterar a metodologia; BLOCO 57–60)

### 1. Qualidade do registro como dado de primeira classe
Cada linha de `food_logs` carrega `food_source`, `quantity_method`, `confidence`, faixa (migração 02). O coletor passa a emitir `confidence` real por refeição e por dia:

| `quantity_method` | confiança do item |
|---|---|
| `scale`, `package`, `recipe` | alta |
| `household` com equivalência do alimento | moderada |
| `visual_user`, `visual_ai` (aceito sem correção) | baixa–moderada conforme escala (`known/calibrated` → moderada; `approximate/unavailable` → baixa) |
| `food_source = 'ai_estimate'` | baixa, sempre |

Confiança do **dia** = mínimo entre (média ponderada dos itens) e (completude do dia: nº de refeições registradas vs. `meals_per_day` do perfil). Dia com 1 refeição em 4 → "parcial", nunca entra em médias de aderência/calibração como dia completo.

### 2. Data Hub / Snapshot
`MetricCell.confidence` para `calories/protein/carbs/fat` = confiança do dia (acima), não `'high'` fixo. Acrescentar `provenance: { items: n, estimated: n, weighed: n, photo: bool }` para o rótulo "fonte · quando · confiança" exigido pelo design system.

### 3. Autopilot / calibração
- `loggedDays` só conta dias **completos ou marcados completos pelo atleta** ("foi só isso hoje").
- `targetAdherence` ignora dias parciais; `low_adherence` só com ≥ 5 dias completos.
- Calibração: `avgDailyIntakeKcal` sobre dias completos; peso da amostra = confiança do dia. Continua display-only até validação; se vier a alimentar `proposeTarget`, passa pelo mesmo portão de confirmação.
- Nenhum item não confirmado (rascunho offline, análise não salva) toca `food_logs`.

### 4. AthleteState V2
`adherence.nutrition` passa a ser **aderência à meta em dias completos**; `loggingAdherence` vira campo separado. O "limitador" só aponta nutrição com ≥ 7 dias de dados de confiança ≥ moderada.

### 5. Coach IA (BLOCO 60)
Bloco `[NUTRIÇÃO]` do `athlete-context.ts` ganha, por refeição recente (últimas 3) e sem valores inventados:
```
Almoço 12:40 · 4 itens · 612 kcal (faixa 540–710) · fontes: TACO 3, OFF 1 · quantidades: 1 pesada, 3 visuais
  incerto: azeite não confirmado; arroz 160 g (estimado 120 g, corrigido pelo atleta)
```
O Coach explica reconhecimento, método de quantidade, composição usada e incertezas; **não altera** valores (nenhum tipo de ação escreve `food_logs`/metas — já é assim; manter a lista de ações sem adicionar escrita nutricional). Propostas de meta continuam via `ActionPreview`/portão.

### 6. Treino e cardio (BLOCO 58)
`nutrition-training-demand.ts` e `cardio-energy-engine.ts` consomem metas e tendências (14–28 d), não refeições isoladas. Manter. Acrescentar `dataQuality.nutrition` ao `AthleteState` para que recomendações de recuperação/energia exibam "baseado em 9 dias completos, confiança moderada".

### 7. Correções de bugs de integração (independentes do Vision)
- `athlete-context.ts:424` contar **dias** (`logged_at.slice(0,10)` em fuso local).
- Unificar "hoje" (local `America/Sao_Paulo`, como `localDateISO()`) no coletor e no `athlete-360`.
- `today-meals.tsx`: edição recalcula pelo motor com `food_id`; exclusão remove a foto.
- `delete-account`: paginar `list()`.

## Invariantes de integração (testes)
- Registro não confirmado nunca em `food_logs`.
- Dia parcial não altera `targetAdherence`, score ou calibração.
- `MetricCell.confidence` de nutrição nunca `'high'` se houver item `ai_estimate` ou `visual_ai` sem escala.
- Nenhuma ação do Coach escreve em `food_logs`, `nutrition_goals`, `profiles.calorie_target`.
