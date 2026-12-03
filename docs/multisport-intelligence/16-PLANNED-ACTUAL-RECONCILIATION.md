# 16 — Reconciliação planejado × realizado

## 1. Quando roda

- Ao importar/registrar uma atividade realizada (evento `SportActivityImported` / `ActivityLogged`).
- Ao concluir manualmente uma planejada ("Marcar como feita").
- No fechamento do dia (job leve na abertura do app / cron existente): planejadas com data passada e sem par → `not_completed` (não `cancelled`).

## 2. Pontuação (`reconcileCandidates`, puro)

Para cada planejada `P` (ocorrência avulsa ou virtual) × realizada `R` do mesmo usuário em ±6 h:

| Critério | Pontos |
|---|---|
| mesma modalidade | +0,45 · mesma família +0,30 · `R.other.unknown` +0,15 · famílias diferentes **= 0 (sem par)** |
| \|início_R − início_P\| ≤ 15 min +0,30 · ≤ 45 min +0,20 · ≤ 120 min +0,10 |
| duração realizada / prevista entre 0,6 e 1,4 +0,15 · entre 0,4 e 2,0 +0,05 |
| título da origem contém nome personalizado da planejada +0,10 |

Decisão: ≥ 0,80 → **auto-link**; 0,55–0,80 → `awaiting_confirmation` com sugestão; < 0,55 → sem par. Se duas planejadas disputam a mesma realizada (funcional 19h e corrida 19h30 agendadas), nunca auto: pede confirmação (BLOCO 25).

## 3. Efeitos do link

- `planned.status = completed` (ou `partially_completed` se duração < 60 % da prevista), `completed_activity_id/table` preenchidos.
- `realized.planned_activity_id` preenchido; `recurrence_id` copiado.
- O calendário mostra **uma** atividade lógica: cartão com "Previsto 60 min · Feito 54 min · RPE 7".
- Contagem para carga/nutrição/recuperação: só a realizada. A planejada nunca conta (BLOCO 39).

## 4. Concluir manualmente e depois chegar o relógio (BLOCO 26, cenário 06)

1. Atleta marca a planejada como feita sem dados → cria `cardio_sessions` manual mínima (`duration_only`, `confidence low`) ligada à planejada.
2. Chega a sessão do relógio → dedup L2 (`08`) encontra a manual (mesma família, mesmo horário) → **mescla na mesma linha**: métricas medidas entram, RPE/observações do atleta ficam, `provenance` registra as duas fontes. Continua uma atividade lógica, um gasto.

## 5. Cancelar / não realizar

`cancelled` é decisão do atleta (ou override da série); `not_completed` é constatação do sistema. Ambas visíveis, nunca contadas, e **não** geram "culpa" no texto do Coach — viram dado de aderência (`30`: planejado × realizado).

## 6. Invariantes

- Nunca existem duas realizadas para a mesma planejada.
- Planejada sem par após a data → `not_completed`, nunca `completed`.
- Famílias diferentes nunca se reconciliam automaticamente.
- Ambiguidade (≥ 2 candidatas acima de 0,55) sempre pede confirmação.

## Implementado na Fase 3 (2026-12-02)

`reconcileRealized` roda após inserir em `health-sync` e na importação da tela (e ao registrar manualmente, via POST `/api/activities`); auto-link grava `planned.status`/`completed_activity_id` e `cardio_sessions.planned_activity_id`; sugestão vira `awaiting_confirmation` com o botão "É a mesma?"; `closePastPlanned` roda ao abrir a janela. `completePlannedManually` cria a realizada mínima e liga (cenário 06, passo 1); a mescla com o relógio que chega depois depende da dedup L2 na importação (Fase 4, Changes API).
