# 15 — Motor de recorrência

## 1. Modelo: RRULE (RFC 5545) sem materialização infinita

- Série = `activity_recurrences` com `rrule`, `dtstart`, `tz`, `until|count`.
- Ocorrência = **virtual** até alguém mexer nela. Vira linha em `planned_activities` (com `recurrence_id + occurrence_date`) apenas quando: editada só ela, concluída manualmente, reconciliada com uma atividade realizada, ou cancelada (via `activity_occurrence_overrides`).
- Janela de expansão: a consultada pela UI (≤ 3 meses) — e, para motores (previsão de demanda, conflitos), 14 dias à frente. Nenhum job cria ocorrências futuras em massa.

## 2. Subconjunto suportado de RRULE

| Pedido (BLOCO 23) | RRULE |
|---|---|
| Diariamente | `FREQ=DAILY` |
| Semanalmente / dias específicos | `FREQ=WEEKLY;BYDAY=TU,TH` |
| Quinzenalmente | `FREQ=WEEKLY;INTERVAL=2;BYDAY=SA` |
| Mensalmente | `FREQ=MONTHLY;BYMONTHDAY=15` ou `BYDAY=1MO` |
| Intervalo personalizado | `FREQ=DAILY;INTERVAL=3` |
| Início / término / quantidade / sem término | `DTSTART` / `UNTIL` / `COUNT` / nenhum |
| Exceções | `activity_occurrence_overrides(action='cancel')` (equivalente a EXDATE, mas auditável) |
| Pausa temporária | `paused_from/paused_until` (ocorrências no intervalo não são geradas; a série não é alterada) |

Implementação: biblioteca `rrule` (npm, ~30 kB) **ou** implementação própria do subconjunto acima em `src/lib/calendar/recurrence.ts` (puro, ~150 linhas, sem dependência). Recomendação: própria — o subconjunto é pequeno, testável e evita problemas de fuso da lib.

## 3. Fuso horário

`dtstart`+`tz` definem o horário local da série ("19h em São Paulo"). Expansão: gera datas locais e converte para UTC por ocorrência (horário de verão não muda a hora local). `occurrence_date` é a data local. Mudança de fuso do atleta não altera séries passadas.

## 4. Edição (BLOCO 24)

| Escolha | Operação |
|---|---|
| Só esta ocorrência | `override(action='edit'|'reschedule'|'cancel', original_date)` |
| Esta e as próximas | série atual recebe `until = original_date − 1`; nova série começa em `original_date` com o patch; overrides anteriores ficam na série antiga |
| Toda a série | atualiza a série; **ocorrências já realizadas/reconciliadas não mudam** (estão em `planned_activities` com `completed_activity_id`, fora da expansão) |

Histórico preservado por construção: o que já virou linha nunca é reexpandido.

## 5. Exemplo

Funcional ter/qui 19h, 60 min: `FREQ=WEEKLY;BYDAY=TU,TH`, `dtstart=2026-12-08T19:00 America/Sao_Paulo`, `planned_duration_min=60`, `priority=priority`, `flexibility=fixed`. Cancelar a quinta 2026-12-18 → override `cancel`. A semana seguinte segue normal (cenário 08).

## 6. Testes

Expansão de 8 semanas de ter/qui = 16 ocorrências; com um `cancel` = 15; `paused_from/until` de uma semana = 14; `until` fecha; `count=10` fecha; horário de verão não desloca a hora local; "esta e próximas" não toca em ocorrência concluída.

## Implementado na Fase 3 (2026-12-02)

`activity_recurrences` lida em `calendar-io.loadPlanning`; ocorrência vira linha só em `materializeOccurrence` (editar/concluir/reconciliar); PATCH `/api/planned-activities` com `scope` só esta (override) / esta e próximas (`splitSeries` → UNTIL + série nova) / toda a série (update; realizadas intocadas). Prévia das próximas 6 na folha de agendamento.
