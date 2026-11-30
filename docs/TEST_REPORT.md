# Coach EDN V9 — Relatório de Testes

| Suíte | Resultado |
|---|---|
| `tsc --noEmit -p tsconfig.json` (projeto inteiro) | ✅ limpo |
| `npm run test:v9-rest` (adaptive rest + rest-learning + set-type + rir/rpe + validator) | ✅ 18/18 |

Cobertura dos testes novos: composto>isolador, RIR realizado<planejado→+descanso, queda de rendimento→+descanso, feeder→efetiva (mínimo), piso de segurança (não cortar por tempo), aprendizado de descanso (amostra suficiente/insuficiente), estímulo efetivo (preparatória não conta / sem dupla contagem / indireto ponderado), RIR relatado>estimado, iniciante composto RIR≥3, validador reprova warm-up efetivo, cobertura metodológica (parâmetros EDN pendentes).

**Não executado** (exige aparelho/integração): testes E2E por perfil sintético, timer em background, Health Connect real, OTA. Ver KNOWN_LIMITATIONS.
