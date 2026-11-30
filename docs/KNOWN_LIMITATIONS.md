# Coach EDN V9 — Limitações Conhecidas / Impedimentos Reais

## Fontes metodológicas
- **Curso EDN (Drive): inacessível** (login). Não contornado. → parâmetros numéricos EDN **pendentes**.
- YouTube/Instagram: não extraídos de forma confiável. → regras dependentes ficam `pending_review`.
- **Nenhum número foi atribuído à EDN/Jayme sem fonte.** Todas as faixas são heurísticas conservadoras marcadas como provisórias.

## Escopo entregue vs pendente
**Entregue nesta onda (código + testes):**
- Base metodológica `src/lib/edn-methodology/` (tipos, registro de regras com proveniência, validador).
- `adaptive-rest-engine`, `rest-response-profile`, `set-type-engine`, `rir-rpe-engine` — puros, com suíte `test:v9-rest` (18/18).
- Docs de auditoria e mapeamento.

**Pendente (ondas seguintes — NÃO entregue; não declarar como pronto):**
- Religar `rest-timer` ao `adaptive-rest-engine` + persistência (`rest_prescription_history`, `rest_response_profiles`) + migração de banco (Blocos 16/49).
- Integração do RIR realizado na `set-progression` / Load Intelligence V3 / double-progression (Blocos 17/18).
- Workout Generation V4 (Bloco 06), prioridades equilibradas V4 (Bloco 08), periodização V2 (Bloco 24), deload V2 (Bloco 25).
- Gate de segurança universal em todas as ações (Bloco 40).
- Cardio/concurrent V9, nutrição V9, wearables V9, evolução/decision-outcome V2, coach grounded, dashboard/calendário/perfil V9, gamificação (Fases 06–13).
- Testes E2E por perfil sintético (Bloco 56), auditoria de segurança/performance (Fase 14).

## Infra / dispositivo
- Validação em **dispositivo físico** (Health Connect real, timer em background, OTA) **não executada** nesta sessão — exige aparelho.
- iOS permanece **referência** (sem build/testes).

## Regra de honestidade
Nada acima com status "pendente" deve ser considerado entregue. Contratos/engines sem integração de UI/persistência não são "feature pronta".
