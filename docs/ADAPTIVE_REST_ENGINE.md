# Adaptive Rest Engine (Coach EDN V9)

Motor puro e determinístico que prescreve o descanso **antes da próxima série**.

## Entrada
`prescribeRest(exerciseMeta, completedSet, nextSet, sessionFatigue, restHistory)`
- **exerciseMeta**: isCompound, isIsolation, systemicDemand (0..1), technicalDifficulty (0..1).
- **completedSet**: setType, plannedRir, actualRir (relatado), reps, load, performanceDropVsPrev.
- **nextSet**: setType, isEffective.
- **sessionFatigue**: level (0..1).
- **restHistory**: learnedPreferredSeconds + sampleSize (de `rest-response-profile`).

## Saída `RestPrescription`
recommendedSeconds, minimumSeconds, preferredRange, confidence (high/medium/low), reasonCodes[], **methodologyRuleIds[]** (rastreável), adjustments[].

## Comportamentos garantidos (testados)
- Multiarticular/alta demanda → descanso maior que isolador.
- RIR realizado < planejado → mais descanso (regra `rest.effort_increases_rest`).
- Queda de rendimento → mais descanso.
- Feeder→efetiva garante mínimo para não comprometer a série efetiva.
- Pisos de segurança (composto ≥ 90s); **nunca corta descanso só para caber no tempo**.
- Aprendizado individual (≥4 observações comparáveis) puxa a recomendação para o descanso que preserva rendimento.

## Limitações
- As **faixas numéricas base** (`REST_RULES`) são heurísticas conservadoras **pendentes de validação** com o material oficial EDN.
- O **Rest Timer V2** (componente de UI, timestamps reais/background) e a **persistência** de `rest_prescription_history` ainda **não foram religados** — ficam para a próxima etapa da Onda 2.
