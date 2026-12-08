# 09 — Auditoria do Perfil Canônico do Atleta

Commit auditado: `afdae17` · Escopo: perfil, objetivos e bioimpedância (como dado de perfil).
Testes desta frente: `scripts/methodology-audit/integration/0*.ts` (saída real em `_parts/integration-tests-output.txt`).
Classe metodológica dominante dos achados: **EDN_ENGINEERING** (regras de dados/arquitetura; não há ensinamento do Jayme sobre modelagem de perfil). Onde há conteúdo de treino/nutrição, a fonte é a skill secundária → **JAYME_INFERRED (fonte secundária, a confirmar)**.

## 1. Existe fonte única de verdade? **Não.**

Há **seis construtores de "estado do atleta"**, cada um com suas próprias consultas e regras:

| # | Construtor | Arquivo | Quem consome | Usado para decidir? |
|---|---|---|---|---|
| 1 | `AthleteContext` ("Única fonte de verdade", cabeçalho) | `src/lib/edn/athlete-context.ts` | Coach IA (`/api/ai-coach`), `/api/daily-briefing`, `/api/athlete-360` (scores) | Sim — é o que o Coach lê |
| 2 | `computeAthleteState` (performance-engine) | `src/lib/edn/performance-engine.ts:77` | `/api/pre-workout-check` | Sim — ajuste do treino do dia |
| 3 | `AthleteState` v1 (`mergeAthleteState`) | `src/lib/athlete-os/athlete-state.ts:74` | só dentro de `/api/athlete-360` + `persistStateSnapshot` | Exibição/telemetria |
| 4 | `AthleteStateV2` | `src/lib/athlete-os/athlete-state-2.ts:287` | `/api/athlete-360` → Central, calendário (`recovery.category`) | Exibição (limitador, safetyLevel) |
| 5 | `CurrentAthleteSnapshot` (+ `data-resolution-engine`) | `src/lib/athlete-data/current-athlete-snapshot.ts` | `/api/current-snapshot`, telas Evolução/Nutrição/Central | Só exibido |
| 6 | `CanonicalBodyState` ("fonte ÚNICA de dados corporais") | `src/lib/edn/canonical-body-state.ts` | só `/api/body-state` | Só exibido |

Além disso, `generate-workout`, `autopilot` e `cardio-intelligence` leem `profiles`/`bioimpedance_data` diretamente.
Três resolvedores de conflito coexistem com regras quase iguais: `canonical-body-state.resolveCanonicalMeasurement`, `athlete-data/measurement-resolver`, `athlete-data/data-resolution-engine`.

**Teste IN-05a (real):** atleta com perfil 90 kg (sem data), bioimpedância 85 kg (60 dias), pesagem manual 82 kg (20 dias), balança conectada 81,4 kg (ontem):

| Consumidor | Peso usado |
|---|---|
| Metas de nutrição em `/api/athlete-360` (`measurement-resolver`) | 81,4 |
| CurrentAthleteSnapshot / `/api/body-state` | 81,4 |
| **Coach IA** (`athlete-context.ts:346`, logs 14 d → bio) | **85** |
| AthleteState/EDN 360/snapshot diário persistido (`athlete-360/route.ts:139,355`) | **85** |
| Gerador de treino (`generate-workout/route.ts:149`) | **85** |
| Confiança nutricional do autopilot (`autopilot/route.ts:274`) | **85** |

Dois pesos distintos na mesma resposta de `/api/athlete-360`. Bioimpedância de 60 dias vence pesagem de ontem em 4 de 7 consumidores.

## 2. Campos: obrigatórios, opcionais, estimados, desatualizados, desconhecidos

Não há contrato de obrigatoriedade. `profile_completion_pct` existe, mas nenhum motor bloqueia decisão por campo faltante. Levantamento dos defaults (ausência → valor):

| Campo ausente | Vira | Onde | Efeito |
|---|---|---|---|
| Objetivo | `maintenance` (perfil/nutrição/evolução) **e** `hypertrophy` (treino) | `goal.ts:19`, `generate-workout/route.ts:144`, `exercise-selector.ts:437` | Treino de hipertrofia + nutrição de manutenção para o mesmo vazio |
| Altura / idade | 175 cm / 30 anos | `nutrition-autopilot.ts:142-143`, `autopilot/route.ts:275` | Rotulado "estimated" na confiança — ok, mas entra no cálculo |
| Experiência | `beginner` | `athlete-context.ts` (goals), `generate-workout` | Coach trata desconhecido como iniciante |
| Frequência semanal | 3 | `athlete-context.ts` `daysPerWeekPlan` | Aderência calculada sobre 12 sessões presumidas |
| RIR não registrado | **2** (Coach) / descartado (pré-treino) | `athlete-context.ts:382` | RIR médio inventado no contexto do Coach |
| "PR nas últimas 4 semanas" | qualquer série `topset` em 14 dias | `athlete-context.ts:384` | Nome promete PR; mede presença de top set |
| Meta de cardio | 20 km/semana para todos | `athlete-context.ts:418` | Score de cardio 0% para quem não corre → derruba score geral |
| TMB | peso × 24 (H) / 22 (M), sem rótulo "estimada" | `athlete-context.ts:353` | Coach recebe "TMB: X kcal" como dado |
| Recuperação sem wearable/anamnese | 70–80 = **"good"** | `recovery-engine.ts:73`, `athlete-context.ts:429` | **SF-04a:** sem dado → 75 (good) |
| Dias desde o último treino | fixo **1** | `athlete-360/route.ts:124` | Recuperação da Central ignora o histórico real |
| Meta calórica (ação direta) | 2000 kcal; piso 1200 kcal | `apply-action/route.ts:42-51` | Piso único, sem sexo/peso |
| Proteína (ação direta) | 160 g | `apply-action/route.ts:79` | Número fixo fora do motor |

**Estimado:** `nutrition-autopilot` marca `weightIsAssumed` e `nutrition-confidence-system` rotula `estimated`; o contexto do Coach não carrega nenhuma marcação.
**Desatualizado:** `data-resolution-engine` tem `isStale` por métrica (peso 7 d, %G 21 d), mas **peso do perfil sem data volta com `ageDays=null, isStale=false`** (PR-05b). O Coach e o gerador usam a última bioimpedância de qualquer idade, sem exibir a data.
**Desconhecido:** não existe estado "desconhecido" como saída de motor — a ausência vira default numérico.

## 3. Ausência vira zero? Sim, em pontos que pesam em decisão

- `cardio_score: null` persistido no snapshot diário, mas `cardioAdherence = km7d/20` → 0 quando não há corrida (score geral cai ~15 pts para quem só faz musculação).
- `athlete-360/route.ts:355` grava `edn_score: ... ?? 0` quando falta score.
- `apply-action` usa `?? 2000`/`?? 160` e `Math.max(1200, …)`.

## 4. Objetivos

| Requisito | Estado | Evidência |
|---|---|---|
| Distinguir hipertrofia, perda de gordura, recomposição, força, condicionamento, corrida, manutenção, saúde | **Incorreto** | `CanonicalGoal` tem 7 valores; `strength`, `health`, `running` colapsam em `maintenance` no perfil (IN-07a). `set_goal 'strength'` é recusado (IN-07d). O gerador conhece `strength/running/health`, o perfil não. |
| Prioridade principal × secundárias | **Ausente** | Só `profiles.main_goal` (1 valor) + `aesthetic_goal` (texto livre). |
| Conflito explicado e confirmado | **Ausente** | `getEffectiveObjective` troca hipertrofia → recomposição quando %G > 25 (H) / > 35 (M) **com uma única bioimpedância**, sem pedir confirmação (SF-03e). O ramo "%G > 30 → weight_loss" é inalcançável (SF-03f). |
| Normalização única | **Incorreto** | 4 normalizadores: `goal.canonicalGoal`, `nutrition-goal-map.normalizeGoal`, `goal-progress-engine.normalizeGoal`, `exercise-selector.getEffectiveObjective`. `mass_gain` → `mass_gain`/`lean_bulk`/**`maintenance`**/`hypertrophy`; `cutting` → `definition`/`weight_loss`/`cutting`/**`hypertrophy`** (tabela em IN-07a). |
| Mudança de objetivo propaga | **Incorreto** | `set_goal` só altera `profiles.main_goal`; `calorie_target` permanece (autopilot só regrava com confirmação), plano de treino não é marcado; a mensagem diz "macros e calorias recalculados automaticamente" (IN-07c). |

## 5. Bioimpedância como dado de perfil

| Requisito | Estado | Evidência |
|---|---|---|
| Origem e data | Parcial | Data obrigatória e não futura (`bioimpedance-review.ts:31`); `source` é texto livre com padrão `'Zepp Life'` (`evolucao/page.tsx`). |
| Aparelho/modelo | Ausente | Sem campo. |
| Confiança / OCR revisado | Parcial | `uncertain_fields` destacados na tela; não bloqueiam o salvamento. |
| Duplicidade | Parcial | Só mesma data e diferença < 0,15 kg (SF-03b: 80,0 × 80,2 não é duplicata). |
| Hidratação / jejum / horário | Ausente | `water_pct` é só um número; nenhum protocolo de medição. |
| Comparabilidade | Ausente | Medições de aparelhos diferentes entram na mesma série de tendência. |
| Coerência interna | Ausente | 80 kg com 30 kg gordura + 60 kg magra e %G 8 passa sem erro (SF-03a). |
| Salto abrupto | Ausente | %G 25 → 8 em 7 dias: `status: valid` nos dois resolvedores (SF-03c/d). Só peso tem detector, e só para < 6 h. |
| Decisão relevante com uma medição | **Incorreto** | Uma medição troca o objetivo do gerador (SF-03e) e a TMB da bioimpedância substitui a fórmula no cálculo de metas imediatamente após salvar. |

## 6. Placar de requisitos (perfil + objetivos + bioimpedância)

| Status | Qtde |
|---|---|
| Implementado-validado | 0 |
| Parcial | 8 |
| Incorreto | 6 |
| Ausente | 6 |
| Não verificável | 0 |
| **Total** | **20** |

## 7. Recomendação (resumo — detalhes em 13)

1. Eleger `data-resolution-engine` + `CurrentAthleteSnapshot` como **o** perfil canônico (já tem fonte, data, confiança, stale, conflito) e fazer `athlete-context`, `athlete-360`, `generate-workout`, `autopilot` e `performance-engine` lerem dele. Aposentar `canonical-body-state` e `measurement-resolver` (duplicatas).
2. Introduzir valor `unknown` explícito (não default numérico) para recuperação, experiência e objetivo; decisões de progressão exigem dado conhecido.
3. Um único normalizador de objetivo com `primary` + `secondary[]` e confirmação de conflito.
4. Bioimpedância: campos `device`, `fasting`, `time_of_day`, `reviewed_by_user`; checagem de coerência interna; tendência só com ≥ 2 medições comparáveis do mesmo aparelho.
