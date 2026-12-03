# 22 — Prompt de implementação (para a fase aprovada)

Use após aprovar uma fase. Substitua `{FASE}` e cole no Claude Code dentro de `C:\Coach-EDN`.

---

Implemente a **Fase {FASE}** do plano `docs/multisport-intelligence/21-IMPLEMENTATION-ROADMAP.md` do Coach EDN.

Regras fixas:
1. Leia antes: `00`, `01`, `05`, `06`, `07`, `09` e o documento específico da fase (`10`–`17`). O contrato é `contracts/unified-activity.ts`; a migração é a `PROPOSAL_*.sql` da fase — **não aplique DDL via MCP**; entregue o SQL para eu colar e espere a confirmação de que foi aplicado antes de o código depender da coluna. Leituras de colunas novas em consulta separada com try/catch até lá.
2. Evolua os motores existentes (`activity-impact-engine`, `fatigue-state-engine`, `concurrent-training-engine`, `cardio-safety-planner`, `native-normalize`, `health-sync`, calendário J06). Não crie motor, tabela ou serviço quando houver um reaproveitável; quando criar, diga por quê no commit.
3. Um vocabulário de modalidade: `src/lib/sports/catalog.ts`. Qualquer lugar que hoje traduz esporte passa a derivar dele.
4. Determinístico decide; IA explica. Nenhuma ação nova sem `needsConfirmation`. Nenhuma métrica ausente vira número. Nenhuma atividade externa vira série/km. Nenhum gasto duplicado.
5. Para cada mudança de comportamento, um teste puro em `scripts/` registrado em `package.json` e um check na auditoria (`scripts/methodology-audit/multisport/`). A suíte inteira (`rm -rf scripts/.tmp` antes) e as cinco auditorias precisam continuar verdes; se uma asserção antiga codificar o comportamento errado, atualize-a e explique no commit.
6. Verificação antes de qualquer push: `tsc --noEmit`, suíte completa, `next build`, smoke test no build novo. Commits diretos em `main` só depois de eu aprovar o resumo da fase; até lá, trabalhe e me mostre o diff e os resultados.
7. Texto para o atleta em PT-BR direto, sem promessa de resultado, `R$` nunca `$`. Estimativas sempre rotuladas.
8. Perfis fisiológicos permanecem `EDN_ENGINEERING` até eu confirmar a validação com Jayme; não promova a `JAYME_CONFIRMED` por conta própria.
9. Ao terminar, relate: o que mudou e por quê (achado → correção), números antes/depois (sinais de fadiga, carga, testes), o que ficou de fora e o que depende de mim.

Critérios de aceitação da fase estão em `21`; cenários em `19`. Não avance para a fase seguinte.
