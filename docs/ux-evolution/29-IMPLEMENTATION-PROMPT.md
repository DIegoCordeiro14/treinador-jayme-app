# 29 — Prompt definitivo de implementação

Uso: colar este prompt, inteiro, na sessão que vai implementar, **depois** que o dono do produto marcar as aprovações da seção 0. Ele referencia os documentos de `docs/ux-evolution/` como fonte de verdade; não repete o conteúdo deles.

---

## Prompt

Você vai implementar a **UX Evolution V1.0 do Coach EDN** (repositório `C:\Coach-EDN`, Next.js 14 + Supabase + Capacitor), seguindo exatamente `docs/ux-evolution/`. Leia primeiro `00-EXECUTIVE-SUMMARY.md`, `28-IMPLEMENTATION-ROADMAP.md`, `30-ACCEPTANCE-CRITERIA.md`, `31-ROLLBACK-PLAN.md` e `27-REGRESSION-TEST-PLAN.md`. Para cada tela, leia o documento do domínio (`09`–`18`), o design system (`19`), a acessibilidade (`20`) e os mockups/protótipo (`21`, `22`, `23`).

### 0. Aprovações (preencher antes de começar; o que não estiver marcado NÃO é implementado)

- [ ] Quick wins QW-01..QW-18
- [ ] Onda 1 (design system e feedback)
- [ ] Onda 2 (navegação, "+", Início, folha de peso gravando como hoje) · [ ] remover o sino até haver notificações · [ ] busca global
- [ ] Onda 3 (treinos) · [ ] T-01/T-03 escrita de plano fora da execução · [ ] T-05 excluir sessão (soft delete) · [ ] T-10 favoritos unificados
- [ ] Onda 4 (calendário, atividade única, Dispositivos) · [ ] `performed_at` obrigatório · [ ] desconectar Strava · [ ] editar/pausar série na UI
- [ ] Onda 5 (nutrição, metas, peso) · [ ] precedência de peso por data e hora · [ ] validade da TMB da bio (N dias = __) · [ ] recálculo via `pendingTargets` com confirmação · [ ] histórico de peso sem upsert · [ ] meta editável/pausável com faixa segura · [ ] refeição retroativa · [ ] edição no histórico de 7 dias · [ ] recentes/favoritos (onde: __)
- [ ] Onda 6 (Coach e Evolução) · [ ] ações `log_weight` e `adjust_nutrition_target` · [ ] persistência de propostas · [ ] aposentar `/api/apply-action` · [ ] escrita em `recovery_logs`
- [ ] Onda 7 (onboarding, offline, Android) · [ ] rota `/auth/callback` · [ ] XP no servidor · [ ] APK/OTA (data: __)

### 1. Regras invioláveis

1. **Não altere** motores, fórmulas, regras de negócio, políticas de RLS, contratos de API, metodologia, banco, APK ou OTA sem o item correspondente marcado na seção 0. Em dúvida, pare e pergunte.
2. **Nada de implementar à frente da aprovação.** Uma onda por vez, na ordem do `28`. Cada onda atrás de feature flag (`31` §1).
3. **Preserve 100 % das funcionalidades** do `26`. Mudança de lugar, não remoção. Rotas antigas continuam válidas.
4. **Identidade Volt preservada**: só tokens de `globals.css`/`tailwind.config.ts`; nada de hex solto; nada de paleta de concorrente.
5. **Linguagem**: PT-BR direto, com acentos; glossário do `19` no nível 1 e 2; termos técnicos só no nível 3 e com a forma natural primeiro; nunca mensagem de infraestrutura ao usuário; "R$" nunca "$" sozinho; nenhuma promessa de resultado.
6. **Padrões únicos**: um `BottomSheet`, um `ConfirmDialog` com desfazer, um `EmptyState`, um `ErrorState`, um `LoadingSkeleton`, um `Toast`, um `PageHeader`. Nenhum `window.confirm`. Nenhum componente novo quando já existir um (reaproveite `MealLogger`, `activity-sheets`, diálogo de bio, `action-proposals`).
7. **Acessibilidade**: alvos ≥ 44 px, texto ≥ 12 px, foco gerenciado em sheets e diálogos, `inert` no fundo, nomes acessíveis em todo controle, estado nunca só por cor, `aria-expanded`/`aria-pressed` onde couber.
8. **Dados**: nenhum valor inventado; toda medida mostra data e origem; escrita dupla/aditiva onde houver migração; soft delete para exclusões novas.
9. **Segredos** só em variáveis de ambiente; nenhum dado de usuário real em fixtures ou docs.
10. **Não reconstrua** a busca de alimentos nem o Nutrition Vision 3.0; só os aponte.

### 2. Como trabalhar

- Para cada item do roadmap: ler o doc do domínio → implementar atrás da flag → escrever/atualizar os testes do `27` correspondentes → rodar `npm run lint`, `npm test`, `scripts/test-food-search.ts`, e2e da suíte R-xx → conferir os critérios do `30` → abrir PR com: o que mudou, achados do `04` resolvidos (IDs H-xxx), critérios do `30` atendidos, como reverter.
- Commits pequenos, mensagem `feat(ux-evolution): onda N — <tela>` ou `fix(ux-evolution): QW-nn — <achado>`.
- **Não faça push, deploy, migração, APK ou OTA sem pedir.** Entregue SQL de migração como arquivo `PROPOSAL_*.sql` para o dono aplicar.
- Ao terminar uma onda: resumo com critérios atendidos, pendentes, o que ficou atrás de flag, e o checklist do `25` R2 para a rodada com usuários.

### 3. Ordem sugerida dentro de cada onda

1. Componentes compartilhados (se a onda os introduz).
2. Fluxo principal da jornada (mobile primeiro, 390×844), depois desktop (1440×900).
3. Estados: carregando, vazio, erro, offline.
4. Acessibilidade e teclado.
5. Testes e critérios.

### 4. Definição de pronto de uma onda

Todas as INV verdes · suítes R-xx da onda verdes · axe sem violações críticas/sérias nas telas tocadas · critérios do `30` da onda atendidos ou explicitamente adiados com motivo · flag documentada no `31` · PRs revisados · nenhuma funcionalidade do `26` sem caminho.

### 5. O que fazer se encontrar algo não previsto

Registrar em `docs/ux-evolution/results/NOTAS-IMPLEMENTACAO.md` (achado, evidência arquivo:linha, proposta, impacto, se exige aprovação) e seguir com o restante. Não resolver por conta própria o que tocar motor, dados ou contrato.

---

## Contexto para quem implementa (resumo de 10 linhas)

O feedback real ("não tô sabendo", "muito difícil de mexer", "não é nada dinâmico", "difícil editar e excluir treinos", "tem que fazer a bioimpedância de novo", "mostra 89 kg e eu peso 85", "como apago essa meta de calorias / o Coach não muda") tem causas verificadas no código: operações básicas inexistentes (editar exercício, excluir sessão, editar meta), funções escondidas em "Mais" ou só pelo chat, feedback falso ("Aplicar" que não aplica, "Reagendada." sem reagendar), várias verdades para o mesmo dado (peso em 5 tabelas e 4 séries; "hoje" em dois fusos; metas em 3 fórmulas), jargão de motor no nível 1 e mensagens de servidor na tela. A proposta reorganiza por tarefa (barra Início · Treinos · Calendário · Nutrição · Mais + "+"), põe uma decisão por tela, torna os cards acionáveis, cria a folha de peso em 3 interações, edição inline de treino, exclusões com padrão e desfazer, um formulário de atividade, a tela Dispositivos, metas confirmáveis e editáveis, Coach contextual e honesto, e onboarding progressivo. Tudo sem mexer em motor, banco ou contrato até a aprovação específica. O objetivo é tornar o Coach EDN mais simples de usar sem torná-lo menos inteligente.
