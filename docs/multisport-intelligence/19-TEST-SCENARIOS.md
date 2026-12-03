# 19 — Cenários de teste e invariantes

Todos os cenários são **puros** (motores sem banco/rede, como `scripts/methodology-audit/*`) mais um conjunto de integração com o `fakeSupabase` já existente (`integration/_lib.ts`). Local proposto: `scripts/methodology-audit/multisport/` + `scripts/test-multisport-*.js` registrados em `package.json`.

## 1. Cenários obrigatórios (BLOCO 38)

| # | Cenário | Fixture | Esperado (medível) |
|---|---|---|---|
| 01 | Funcional recorrente | musculação 4×/sem (`schedule_config`), série `FREQ=WEEKLY;BYDAY=TU,TH` 19h 60 min fixa prioritária; 3 semanas de ocorrências com RPE 7 | expansão de 6 ocorrências; `weeklyLoad.byFamily.functional > 0`; conflito funcional qua → perna qui < 24 h detectado com `lower ≥ 55`; `proposeConcurrentSchedule` move perna, **não** o funcional; `planMuscleVolume.externalDemand.legs` reduz alvo ≤ 20 % |
| 02 | Natação importada | `NativeWorkout` SWIMMING_POOL 48 min, 1.500 m, FC amostras (cobertura 90 %), laps 25 m | `modality=swim.pool`, `confidence exact`; `specificMetrics.pace100mSec = 192` (2.880 s ÷ 15; o rascunho dizia 112, erro de conta), `laps 60`; `swolf = null` (sem braçadas); `load.method=trimp_edwards`; `dims.muscular.upper > lower`; `jointImpact < 5`; Σ km de corrida = 0; `cardiovascular` semanal sobe |
| 03 | Jiu-Jitsu genérico | MARTIAL_ARTS 62 min, título "Jiu Jitsu", FC 148 | `confidence category/guess`, `needsConfirmation`, candidatas da família luta; após `reclassify_activity → combat.bjj` com `sessionType=rolling`: `grip ≥ 85`; preferência `(zepp, MARTIAL_ARTS) → combat.bjj` gravada; próxima importação igual vem pré-classificada e ainda não confirmada |
| 04 | Boxe e musculação | boxe manual RPE 9, 60 min, 8×3; treino de superiores 10 h depois | pré-treino: `fatigueByRegion.upper ≥ 55` → RIR +1 em desenvolvimento/supino, volume −15 %; **sem** FC/RPE (variante): nenhuma redução, nota "sem intensidade"; nunca `increase_load` |
| 05 | Registro manual retroativo | `log_activity` de ontem, só modalidade+duração | gravada com `confidence low`, `energyKind=estimated_met` rotulado; `fatigue-state` recalcula; evento `ActivityLogged`; calendário mostra no dia certo |
| 06 | Reconciliação | planejada qui 19h funcional 60 min → "marcar como feita" (cria manual mínima) → relógio importa EXERCISE_CLASS 19:05 54 min | L2 ≥ 0,85 → **mesma linha**; `planned.status=completed`; `completed_activity_id` único; carga contada 1×; `provenance` lista as duas fontes |
| 07 | Duplicidade entre fontes | mesma luta via HC (BOXING) e Strava ("Workout") a 2 min | score 0,74 → `suggested`; **não** mescla sozinho; após "mesclar": 1 linha, 2 `cardio_session_sources`, calorias do relógio (ativas), RPE do manual; TDEE semanal conta 1× |
| 08 | Recorrência com exceção | ter/qui 8 semanas; cancelar qui 18/12 | 15 ocorrências; `override(cancel)`; semana seguinte intacta; "esta e próximas" em 09/01 fecha série com `until` e abre nova; ocorrência concluída em 11/12 não muda |
| 09 | Dados insuficientes | OTHER_WORKOUT 40 min, sem FC/distância/título | `other.unknown`; `load.method=unknown`, `dims.muscular` zeros, `confidence low`; `specificMetrics=null`; kcal **não** estimada (sem perfil); UI "só duração" |
| 10 | Restrição física | condição joelho `rehab` confirmada + futebol/funcional com salto/corda agendados | `cardio-safety-planner` multiesporte: futebol `restricted`, funcional `caution` (impacto), natação `compatible`; gate de treino reduz salto; Coach cita a condição, não diagnostica |
| 11 | Mudança de objetivo | hipertrofia → `fat_loss` com funcional ter/qui e BJJ seg | `set_goal` dispara reavaliação: nutrição propõe déficit contido por carga externa (IN-01), cardio complementar não sobe (estímulo já alto), musculação mantém âncoras; nenhuma mudança aplicada sem confirmação |
| 12 | Offline | `log_activity` sem rede (outbox) → reconecta → flush → HC importa a mesma sessão | 1 linha; outbox idempotente (id do cliente); dedup L2 após flush; `sync_pending` → `completed` |

## 2. Invariantes (BLOCO 39) — um teste cada

1. Nenhuma atividade contada duas vezes: `countRealized(day) == distinct(logical activity)`.
2. Planejada nunca realizada: `weeklyLoad` ignora `kind='planned'`; TDEE ignora planejadas.
3. Modalidade desconhecida nunca arbitrária: `fromHealthConnect(999)` → `other.unknown`; MARTIAL_ARTS nunca → `combat.bjj` sem confirmação/título.
4. Métrica ausente nunca inventada: `specificMetrics` sem chaves `undefined→valor`; `swolf` sem braçadas = `null`.
5. Cardio não vira km: boxe/natação/funcional → `km = 0`, `cardiovascular > 0`.
6. Externa não vira séries: `session_sets` e `weekly_sets` inalterados após importar BJJ/funcional.
7. Gasto não duplicado: dia com total do relógio **ou** sessões — asserção no `energySource`.
8. Restrição respeitada: condição confirmada bloqueia/cautela em todas as famílias com `jointImpact`/`grip` relevantes.
9. Recorrência finita: expansão limitada à janela; nenhum insert em massa (contador de inserts = 0 na expansão).
10. Histórico intocável: editar série não altera ocorrências com `completed_activity_id`.
11. Confirmação obrigatória: todas as 6 ações novas → `needsConfirmation = true`.
12. Nenhum cálculo só na IA: snapshot do prompt não contém números que não existam no `[ATIVIDADES]` gerado pelos motores (teste de string, como AI-08f).

## 3. Regressão

- Suíte atual (122 scripts) + auditorias (282 verificações) continuam verdes a cada fase.
- `test:cardio-os` ganha fixtures de natação/luta/funcional.
- Auditoria de cardio: novos checks CA-20..CA-26 (multiesporte) sem remover os 47 existentes.

## 4. Interface

- Web: Playwright nas telas M01–M18 (estados), checando ausência de "0" para dados ausentes, proveniência visível, confirmação antes de aplicar.
- Emulação mobile: viewport 412×915, voltar fecha folha.
- Android real: roteiro manual em `20` (permissões, Changes API, worker em background, offline).
