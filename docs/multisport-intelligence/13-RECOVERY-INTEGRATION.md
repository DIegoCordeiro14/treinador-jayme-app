# 13 — Integração com recuperação

## 1. Hoje

`recovery-engine` recebe `sessionsLast7`, `plannedPerWeek`, `cardioAcwr` (km), `recentPerformanceDeltaPct`, wearable (com idade), anamnese e, desde IN-01, déficit energético. Atividades externas só aparecem via `cardioAcwr` em km → lutas/funcional/natação sem distância não afetam a recuperação sistêmica, e a fadiga **localizada** vive em `activity_fatigue_signals` (só de corrida).

## 2. Proposta

- `RecoveryInput` ganha `externalLoad7dAu`, `externalLoad28dAu`, `acwrInternal` e `fatigueByRegion` (lower/upper/core/grip/central após decaimento). `cardioAcwr` em km permanece para corredores (ACWR mecânico de impacto).
- Fadiga sistêmica entra como já entra o ACWR (−5/−10); fadiga localizada **não** baixa o score global — vai para `factors` e para o pré-treino por região (não faz sentido rebaixar "recuperação geral" porque a pegada está cansada).
- `recoveryBaseH` do perfil é só a meia-vida inicial do decaimento; a **resposta individual** corrige: se o atleta repete desempenho em 24 h após BJJ, `training_response_profiles` (já existe para volume) ganha `recoveryHalfLifeByFamily` ajustado por EMA. Sem tempo universal (BLOCO 18).
- Desconforto registrado na atividade (`discomforts`) alimenta `detectRecurringDiscomfort` com `source='activity'` → o joelho dolorido em três futebóis conta para o gate de segurança do treino.
- HRV/sono/FC repouso continuam prevalecendo quando frescos (SF-04c).

## 3. Invariantes

- Duas semanas de BJJ 3×/sem sem corrida: `acwrInternal` não nulo, `cardioAcwr` (km) nulo, recuperação reflete a carga.
- Natação não cria `fatigueByRegion.lower` dominante.
- Atividade sem intensidade: contribui com `confidence: low`; `factors` diz "carga externa estimada por duração".
- Score de recuperação não cai por `grip` alto; o pré-treino avisa a região.

## Implementado na Fase 2 (2026-12-02)

RecoveryInput.acwrInternal/externalLoad7dAu/externalLoadConfidence/fatigueByRegion; pré-treino expõe fatigueByRegion + regionAdvice + todayRegionFatigue. recoveryHalfLifeByFamily individual fica para depois (precisa de histórico).
