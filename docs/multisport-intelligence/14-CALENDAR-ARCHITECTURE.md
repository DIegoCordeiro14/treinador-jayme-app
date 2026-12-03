# 14 — Calendário esportivo unificado

## 1. Fontes de eventos (uma grade)

| Camada | Origem | Cor/ícone APEX | Status possíveis |
|---|---|---|---|
| Musculação planejada | `schedule_config.pattern/day_assignments` (hoje) → ocorrências virtuais; opcionalmente `planned_activities(created_by='generator')` | `--brand` | planned / completed (reconciliada com `workout_sessions`) / not_completed |
| Musculação realizada | `workout_sessions` | `--brand` cheio | completed |
| Cardio prescrito | `schedule_config.cardio` → ocorrências virtuais | `--cardio` | planned / completed / not_completed |
| Atividade importada | `cardio_sessions` (provider ≠ manual) | cor da família + ícone do provedor | completed / awaiting_confirmation (modalidade a confirmar) |
| Atividade manual | `cardio_sessions` (provider = manual) | cor da família | completed / partially_completed / sync_pending |
| Atividade agendada avulsa | `planned_activities` | contorno tracejado | planned / in_progress / completed / cancelled / not_completed |
| Recorrência | `activity_recurrences` expandida na janela + `activity_occurrence_overrides` | contorno tracejado + ícone de repetição | idem |
| Competição | `planned_activities(priority='competitive')` + `profiles.target_race_date` | `--warning` + troféu | planned / completed |
| Recuperação ativa / descanso | `planned_activities(modality mobility.*)` ou dia sem nada | `--recovery` | — |

Cores por família: força `--brand`, cardio `--cardio`, aquático `#5FB8FF`, luta `#FF8A5B`, funcional `#F5D04C`, coletivo/raquete `#36C98F`, mobilidade `--recovery`. Estado **nunca só por cor** (regra APEX 1): ícone + texto ("realizada", "a confirmar", "cancelada").

## 2. Consulta de uma janela

```
GET /api/activities?from=&to=&view=day|week|month
  → realized = v_unified_activities (kind='realized') ∩ janela
  → planned  = planned_activities ∩ janela (avulsas e ocorrências materializadas)
  → virtual  = expandRecurrences(activity_recurrences ativas, overrides, janela)  -- 15
  → legacy   = scheduleConfigToOccurrences(schedule_config, janela)             -- compat com o plano atual
  → merged   = reconcile(realized, planned ∪ virtual ∪ legacy)                     -- 16: UMA atividade lógica
  → + weeklyLoad por semana da janela (barra de carga esportiva no topo)
  → + conflicts (motor concorrente multiesporte) por dia
```

Cache: `getJSON` existente (`fetch-cache`) por janela; invalidação por eventos (`SportActivityImported`, `PlannedActivityChanged`, `RecurrenceChanged`).

## 3. Interações (Web e Android)

- Toque no dia → folha de detalhe (já existe o padrão `sheet()`): lista de atividades lógicas com estado, origem, carga; botões **Registrar atividade realizada** (BLOCO 21) e **Agendar atividade** (BLOCO 22).
- Toque na atividade → detalhe por família (`18`): planejado × realizado lado a lado quando reconciliada.
- Toque longo (Android) / menu (Web) em ocorrência recorrente → "só esta / esta e próximas / toda a série" (BLOCO 24).
- Arrastar (Web) para reagendar avulsa ou "só esta" ocorrência; atividades `flexibility='fixed'` não arrastam (BLOCO 27).
- Semana mostra a barra de carga esportiva (au, por família) e os conflitos; mês mostra densidade.

## 4. O que NÃO muda

`schedule_config` continua sendo a fonte da programação de musculação gerada (compatibilidade com Dashboard "Treino de hoje"); o calendário apenas o lê como mais uma camada. Migrar musculação para `planned_activities` é fase opcional posterior.

## 5. Prioridade e flexibilidade (BLOCO 27)

`priority`/`flexibility` entram no motor de reorganização (`proposeConcurrentSchedule`): atividades `fixed` + `mandatory/priority` são âncoras; musculação e cardio complementar se movem em volta. **Nunca** reagendar silenciosamente uma atividade externa fixa — só propor.

## Implementado na Fase 3 (2026-12-02)

`src/lib/sports/calendar.ts` (puro) + `calendar-io.ts`; `GET /api/activities?from&to` devolve `{activities, autoLinks, suggestions, closeDay, weeks, tablesAvailable}`; tela Calendário mostra agendadas/séries/multiesporte com estado em texto, carga semanal por família na visão de semana, Registrar/Agendar no detalhe do dia. Arrastar para reagendar e Playwright ficaram de fora.
