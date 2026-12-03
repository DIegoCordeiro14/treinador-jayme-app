# 08 — Estratégia de deduplicação e sincronização

## 1. O problema real (cenário 07 e 10)

A mesma sessão de boxe pode chegar por: relógio → Health Connect (`external_id` do HC), Strava (id do Strava), registro manual do atleta e, no futuro, HealthKit. Hoje:

- `health-sync.ts` dedup só por `provider::externalId` — duas fontes diferentes passam.
- `cardio/page.tsx:importRun` dedup por `performed_at` **idêntico** — Strava arredonda segundos, falha.
- `activity-fingerprint.ts` usa o rótulo (`'Corrida'`) e a distância — lutas/funcional sem distância e rótulos diferentes entre fontes quebram.
- Exclusão/atualização na origem nunca chega (sem Changes API).

## 2. Chaves em camadas

| Camada | Chave | Decide |
|---|---|---|
| L0 identidade | `(provider, external_id)` | mesma fonte, mesmo registro → **upsert** (atualização, não duplicata) |
| L1 fingerprint canônico | `userId \| familia(modalityId) \| startBucket(2 min) \| durBucket(2 min) \| distBucket(100 m ou 'x') \| geoStart(3 casas ou 'x')` | igual → mesma atividade (auto-link) |
| L2 correspondência tolerante | família igual **ou** uma delas `other.unknown`; \|Δinício\| ≤ 3 min; \|Δduração\| ≤ max(3 min, 10 %); distância ±5 % quando ambas têm | score ≥ 0,85 → auto-link; 0,6–0,85 → **sugerir**; < 0,6 → distinta |
| L3 sobreposição temporal | intervalos se sobrepõem ≥ 70 % da menor duração | reforça L2; sozinha nunca mescla (atividades diferentes podem ser contíguas: aquecimento de corrida + luta) |

Mudanças em relação ao fingerprint atual: **família da modalidade** em vez de rótulo (boxe HC = "Boxe" manual); distância opcional (`'x'`); tolerância de duração relativa (uma aula de 90 min com 7 min de diferença entre fontes é a mesma aula).

## 3. Fluxo

```
chega atividade A (fonte S)
 ├─ L0: existe (S, externalId)? → atualizar campos MEDIDOS não editados pelo atleta; manter editados; registrar lastModifiedAtSource
 ├─ tombstone com fingerprint/externalId? → não reimportar (já existe)
 ├─ candidatas = atividades do usuário em [início−30 min, fim+30 min]
 ├─ L1 igual → link automático: adiciona linha em cardio_session_sources (match_status=auto); NÃO cria sessão
 ├─ L2 score ≥ 0,85 → link automático (idem), merge de métricas por prioridade de fonte (§4)
 ├─ 0,60 ≤ score < 0,85 → cria sessão com status 'completed' + marca par em cardio_session_sources (match_status=suggested) → UI "Essas duas são a mesma atividade?" (BLOCO 10/33)
 └─ senão → sessão nova
```

Regra dura: **duas atividades só são mescladas automaticamente quando L1 ou L2 ≥ 0,85**. Proximidade de horário sozinha nunca mescla (BLOCO 10, último parágrafo).

## 4. Prioridade de fonte na mesclagem (por campo)

| Campo | Prioridade |
|---|---|
| FC (amostras, média, máx) | wearable via HC/HK > Strava > manual |
| distância/rota | GPS do Coach (processado) > relógio > Strava > manual |
| duração | relógio > Strava > manual (a menos que o atleta edite) |
| calorias | medida ativa do relógio > total do relógio (descontando basal) > Strava (estimada) > MET |
| RPE, tipo de sessão, rounds, observações, desconfortos | **manual sempre** (só o atleta sabe) |
| modalidade específica | confirmação do atleta > título da origem > tipo da origem |

Cada campo guarda a origem em `provenance`; o detalhe da atividade mostra "FC: Galaxy Watch · duração: Strava · RPE: você".

## 5. Sincronização (BLOCO 10)

| Caso | Estratégia |
|---|---|
| Importação inicial | janela de 30 dias (limite do HC sem `READ_HEALTH_DATA_HISTORY`); se a permissão de histórico for aprovada, importação retroativa paginada em lotes de 30 dias com progresso |
| Incremental | **Changes API**: `getChangesToken(tipos)` persistido em `health_sync_cursors`; `getChanges` devolve upserts e deleções; fallback para janela por tempo quando o token expira (`changesTokenExpired`) |
| Atualização na origem | `UpsertionChange` → L0 upsert; campos editados pelo atleta preservados |
| Exclusão na origem | `DeletionChange` → soft delete da sessão (`deleted_by='source'`, `deletion_reason='removida no app de origem'`) + tombstone; o atleta vê em "Atividades excluídas" e pode restaurar |
| Reprocessamento | `load_version` ≠ versão atual → recalcular `load`/`data_quality` em lote (job idempotente) |
| Offline | registro manual/agendamento via outbox existente (`insertOrQueue`, id gerado no cliente); ao reconectar, o flush insere e **depois** roda dedup contra o que chegou do relógio enquanto estava offline (cenário 12) |
| Reconciliação com planejado | `16` |

## 6. Dupla contagem energética (BLOCO 16)

- Sessão mesclada = uma linha = um gasto.
- `wearable_metrics.calories_kcal` (diário, do Atalho/Tasker) **não** soma com sessões: o modelo energético usa **ou** o total diário do relógio (quando existe e é `measured_total`) **ou** TMB×fator + sessões líquidas — nunca os dois. Hoje `weeklyCardioNetKcal` já desconta a basal da janela da sessão; a regra nova é a escolha explícita da fonte do dia (`11`).

## 7. Testes previstos (`19`)

Fingerprint: boxe HC × boxe manual 4 min depois e 90→84 min → mesma; corrida 10 km HC × corrida 5 km manual no mesmo horário → distintas (distância); aquecimento 15 min + luta 60 min contíguos → distintas; Strava "Workout" × HC MARTIAL_ARTS mesmo horário → **sugerir** (família incerta), nunca auto.
