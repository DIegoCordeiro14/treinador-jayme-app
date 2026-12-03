# 09 — Multisport Load Engine

## 1. Por que um motor novo (e o que ele reaproveita)

Hoje a "carga" de cardio é km (`computeCardioLoad`), e a fadiga vem de `activity-impact-engine` com `trainingLoad = duração × intensidade² × 1,6` e distribuição fixa por 8 kinds. Isso já é um TRIMP simplificado — a proposta **evolui** esse motor em vez de substituí-lo: mesmo decaimento, mesmas regiões, perfil por modalidade em vez de tabela de 8 linhas, e método escolhido pelos dados disponíveis.

Módulo: `src/lib/sports/load-engine.ts` (puro). `activity-impact-engine.ts` passa a delegar a ele (fachada, como `progression-engine` → `double-progression-engine`).

## 2. Entrada e seleção do método

```ts
computeMultisportLoad({ modalityId, sessionType, durationMin, rpe, hr: { avgBpm, maxBpm, samples?, coveragePct, maxHrRef, restHrRef, sex }, distanceKm, elevationGainM, powerAvgW, specificMetrics, athleteProfile: { experience, individualResponse? } })
```

| Dados disponíveis | Método | Unidade | Confiança |
|---|---|---|---|
| amostras de FC com cobertura ≥ 60 % + FCmáx de referência (`resolveMaxHr`) | **TRIMP Edwards** (tempo em zona × 1..5) | au | high |
| FC média + FCmáx + FC repouso | **TRIMP Banister** (ΔFC × duração × e^(b·ΔFC)) | au | medium |
| RPE da sessão (1–10) informado | **sRPE** (RPE × minutos) | au | medium (high se validado com FC em sessões anteriores) |
| só duração + modalidade | **duration_modality** (duração × intensidade do perfil × fator) | au | low |
| nada além de duração, `other.unknown` | `unknown` | — | low (carga só sistêmica, sem distribuição) |

Regras (BLOCO 14):
- **Não somar métodos**: escolhe-se um para `internal.value`; os demais ficam em `alternatives[]` para calibração.
- **Não somar unidades**: km, W, rounds nunca entram na mesma soma; são `specificMetrics`.
- **Indicador normalizado "au EDN"**: TRIMP Edwards é a referência; sRPE é calibrado por atleta (razão média TRIMP/sRPE nas sessões que têm ambos; antes de 5 sessões usa-se 1,0 — documentado como limitação). Escala e calibração ficam em `load.limits`.
- Potência (bike) alimenta `specificMetrics` e, quando houver FTP no perfil, um `tss_like` em `alternatives` — não vira `internal` nesta versão.

## 3. Dimensões (0–100)

A partir da carga interna `L` e do perfil modulado `P` (= perfil × `sessionType` × ajuste por intensidade medida):

```
cardiovascular = sat(L × P.aerobic/100)
metabolic      = sat(L × P.metabolic/100)
neuromuscular  = sat(L × P.neuromuscular/100)
systemic       = sat(L × max(P.anaerobic, P.aerobic×0.7)/100)
jointImpact    = sat(P.jointImpact × f(duração, distância, saltos))
muscular.X     = sat(L × P.muscular.X/100)   // lower, upper, core, grip
sat(x) = 100 × (1 − e^(−x/60))              // saturação suave, mesma ideia do fatigue-state atual
```

`recoveryHintH` = `P.recoveryBaseH` ajustado por intensidade medida (±30 %) e **nunca** apresentado como tempo universal — é prior; `fatigue-state-engine` aplica decaimento por dimensão com meia-vida do perfil e o estado real do atleta (HRV, sono, desconforto, desempenho) corrige (`13`).

## 4. Saída (persistida em `cardio_sessions.load`)

Ver `05 §6`. `limits[]` sempre explica: "sem FC: TRIMP indisponível", "sRPE não calibrado (n=2)", "sessionType ausente: perfil médio", "modalidade a confirmar".

## 5. Agregações semanais (substituem km7/km28)

`weeklyLoad(userId, janela)` → `{ internalAu, byDim, byModality, byFamily, acwr: { internal: au7/(au28/4), legacyKm?: só corrida } }`. `computeCardioLoad` continua existindo para corredores (km é a unidade certa da **meta de corrida**), mas o **ACWR de recuperação** passa a ser em au.

## 6. Invariantes testáveis (`19`)

- BJJ técnica 60 min RPE 4 < BJJ rola 60 min RPE 8 em `internal`, `neuromuscular`, `grip`.
- Natação 1500 m: `muscular.upper` > `muscular.lower`; `jointImpact` ≈ 0.
- Mesma sessão com FC e com RPE: `internal` dentro de ±25 % após calibração; antes disso, `limits` cita calibração pendente.
- Atividade só com duração e `other.unknown`: `dims.muscular` = zeros, `confidence = low`, `method = unknown`.
- Soma de km: boxe contribui **0 km** e > 0 au.
- Mudar `sessionType` muda carga; mudar o nome da modalidade sem mudar perfil não muda.
