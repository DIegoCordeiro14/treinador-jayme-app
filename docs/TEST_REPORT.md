# Coach EDN V9 — Relatório de Testes

| Suíte | Resultado |
|---|---|
| `tsc --noEmit -p tsconfig.json` (projeto inteiro) | ✅ limpo |
| `npm run test:v9-rest` (adaptive rest + rest-learning + set-type + rir/rpe + validator) | ✅ 18/18 |
| `npm run test:v9-prog-safety` (double progression + safety gate) | ✅ 13/13 |
| `npm run test:v9-rest-session` (integração execução ↔ descanso) | ✅ 26/26 |
| `npm run build` (com variáveis Supabase fictícias) | ✅ |
| `next lint` nos arquivos alterados | sem erros novos (11 antes / 11 depois — erros pré-existentes de configuração do ESLint) |

Cobertura de `test:v9-rest-session`: tradução de tipos da UI, padrão de movimento → composto/isolador, composto>isolador na sessão, RIR informado < planejado → +descanso, queda de reps com mesma carga → +descanso e motivo, próxima série (índice / outro exercício), aprendizado só com amostra ≥4 e confiança alta com ≥8, fadiga limitada a 0..1, par descanso→série só no mesmo exercício e com descanso medido, versão da regra, classificação de rendimento (carga diferente = não comparável).

Cobertura dos testes novos: composto>isolador, RIR realizado<planejado→+descanso, queda de rendimento→+descanso, feeder→efetiva (mínimo), piso de segurança (não cortar por tempo), aprendizado de descanso (amostra suficiente/insuficiente), estímulo efetivo (preparatória não conta / sem dupla contagem / indireto ponderado), RIR relatado>estimado, iniciante composto RIR≥3, validador reprova warm-up efetivo, cobertura metodológica (parâmetros EDN pendentes).

**Não executado** (exige aparelho/integração): testes E2E por perfil sintético, timer em background, Health Connect real, OTA. Ver KNOWN_LIMITATIONS.
