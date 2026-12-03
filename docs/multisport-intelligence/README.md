# docs/multisport-intelligence

Auditoria e proposta do **Multisport Intelligence Engine** do Coach EDN (2026-12-02). Nenhum motor de produção, migração, APK ou deploy foi alterado nesta entrega.

| Arquivo | Conteúdo |
|---|---|
| `00-EXECUTIVE-SUMMARY.md` | resposta curta, decisões D1–D6, ordem de execução |
| `01-CURRENT-ARCHITECTURE-AUDIT.md` | inventário com evidências (arquivo:linha, tabelas, dados de produção) e achados F1–F20 |
| `02-HEALTH-CONNECT-AUDIT.md` | versão, permissões, registros lidos × disponíveis, sincronização |
| `03-WEARABLE-COMPATIBILITY-MATRIX.csv` | fabricante × app × integração × métricas × limitações |
| `04-SPORT-CATALOG.csv` | 78 modalidades com id estável, hierarquia, mapeamento HC/HK e modos do Xiaomi Watch S4 |
| `23-XIAOMI-S4-WORKOUT-MAP.csv` | os 159 modos oficiais do Xiaomi Watch S4 (FAQ Xiaomi) → modalidade do catálogo; 17 do núcleo com dados profissionais |
| `05-ACTIVITY-DATA-MODEL.md` + `contracts/unified-activity.ts` | Unified Activity Model, estados, colunas, view |
| `06-SPORT-PHYSIOLOGICAL-PROFILES.md` | perfis sp-1 por modalidade, modulação por sessão, fontes |
| `07-IMPORT-NORMALIZATION.md` | normalizador único, confiança, preferência lembrada, back-fill |
| `08-DEDUPLICATION-STRATEGY.md` | camadas L0–L3, prioridade por campo, Changes API |
| `09-MULTISPORT-LOAD-ENGINE.md` | métodos, dimensões, unidade, invariantes |
| `10`–`13` | integração com treino, nutrição, cardio, recuperação |
| `14`–`16` | calendário unificado, recorrência (RRULE), reconciliação |
| `17-COACH-AI-INTEGRATION.md` | bloco `[ATIVIDADES]`, agentes, 6 ações novas |
| `18-APEX-UI-MOCKUPS.md` + `prototype/` | 18 telas Web/Android, protótipo navegável — tema **Volt** (identidade atual), construído sobre `docs/apex-v14/prototype/` |
| `19-TEST-SCENARIOS.md` | 12 cenários + 12 invariantes |
| `20-VALIDATION-REPORT.md` | o que foi validado agora e o que exige aparelho |
| `21-IMPLEMENTATION-ROADMAP.md` | fases 0–5, aceitação, rollback, riscos |
| `24-FASE2-FADIGA-ANTES-DEPOIS.md` | formato do relatório antes × depois dos sinais de fadiga (gerado por `scripts/multisport/fatigue-before-after.ts`) |
| `22-IMPLEMENTATION-PROMPT.md` | prompt para executar a fase aprovada |
| `migrations/PROPOSAL_*.sql` | migrações propostas (não aplicadas) |
| `migrations/PROPOSAL_multisport_phase5_strava.sql` | tabela `strava_connections` (Fase 5) |
| `migrations/BACKFILL_modality_phase1.sql` | back-fill de `modality_id` gerado do catálogo (`npm run multisport:backfill-sql`) |
| `diagrams/integration.md` | fluxos Mermaid |

Abrir o protótipo: `docs/multisport-intelligence/prototype/index.html` no navegador.

**Estado da implementação:** Fases 0 a 4 entregues em 2026-12-02 e Fase 5 (Strava, rota no plugin próprio, agendar offline, arrastar, Playwright) em 2026-12-03 (`src/lib/sports/`, importação, telas M08/M15, Kotlin; `npm run test:multisport`, `npm run audit:multisport` = 56 checks). As migrações das Fases 1, 2 e 3 (`PROPOSAL_multisport_phase1.sql` + `BACKFILL_modality_phase1.sql`; `PROPOSAL_multisport_phase2.sql`; `PROPOSAL_multisport_phase3.sql`) aguardam aplicação pelo usuário, nessa ordem. Fases 2–5: ver `21`.
