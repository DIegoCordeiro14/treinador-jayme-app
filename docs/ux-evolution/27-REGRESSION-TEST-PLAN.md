# 27 — Plano de testes de regressão e invariantes

**Princípio.** A reformulação muda apresentação, navegação e pontos de entrada. Os motores, os dados e os contratos têm de produzir **o mesmo resultado** antes e depois. Este plano define (1) invariantes verificáveis, (2) suítes por domínio ligadas ao `26`, (3) o que roda a cada PR e a cada onda do `28`.

## 1. Invariantes (não podem mudar)

| ID | Invariante | Como verificar | Onde |
|---|---|---|---|
| INV-01 | Para o mesmo `profiles` + histórico, `/api/generate-workout` devolve o mesmo plano (mesma seed/fallback) | snapshot de resposta com fixtures | `scripts/test-*` existente + fixture nova |
| INV-02 | `/api/prescribe-loads` e `adaptive-rest-engine` devolvem os mesmos valores para a mesma sessão | testes unitários já existentes continuam verdes; adicionar snapshot | `src/lib/edn/*` |
| INV-03 | `/api/autopilot` devolve as mesmas metas para os mesmos logs de peso e refeições; `pendingTargets` só é aplicado por POST explícito | teste de API com fixture; assert de que GET nunca grava `calorie_target` além do primeiro | `app/api/autopilot` |
| INV-04 | Nenhuma ação do Coach é aplicada sem passar por `/api/coach-actions/apply` com confirmação; ações destrutivas exigem dupla confirmação | teste e2e: proposta → não aplicada até "Aplicar"; grep de chamadas diretas a `applyAction` fora do portão | `coach-action-preview.ts` |
| INV-05 | Gate de 80 % da anamnese continua bloqueando a geração (412) | teste de API | `generate-workout/route.ts:142` |
| INV-06 | Dados de prescrição e segurança da anamnese continuam obrigatórios (sexo, idade, altura, peso, objetivo, nível, frequência, limitações, condições confirmadas) | teste do fluxo de onboarding progressivo: não gera plano sem eles | `18` tabela de campos |
| INV-07 | RLS: nenhuma nova tela lê dados de outro usuário | testes existentes de RLS + consulta por usuário B em cada endpoint novo | Supabase |
| INV-08 | Toda rota atual continua respondendo (URL direta) | lista de 18 rotas + 4 fora do menu, status 200 autenticado | e2e |
| INV-09 | Fila offline continua entregando os mesmos registros (treino, cardio, peso, refeição, agendamento) | e2e com rede desligada → ligada; contagem antes/depois | `offline-queue.ts` |
| INV-10 | Reconciliação planejado × realizado e dedup (fingerprint, tombstone, score Strava) produzem o mesmo resultado | fixtures existentes do multisport (Playwright) | `e2e/multisport` |
| INV-11 | Nutrition Vision 3.0: busca, ranking de fontes (`edn_base`/`taco`/`tbca`/`off`/`ai_estimate`) e revisão inalterados | `scripts/test-food-search.ts` continua verde | `food-search.ts` |
| INV-12 | Nenhum valor é inventado na gravação de medidas corporais (peso só, %G só se informado) | teste de payload | `11` §5 |
| INV-13 | Precedência de peso: **se e somente se aprovada** a regra nova (11 §6.3), o mesmo conjunto de medições produz o mesmo "peso atual" em Início, Evolução, Nutrição, Perfil, Coach e Central | teste unitário de `canonicalWeight` com fixture de 5 fontes, chamado por todas as telas | `canonical-weight.ts` |
| INV-14 | Nenhuma mensagem de infraestrutura chega à UI | teste que injeta erro 500 em cada API e verifica texto do toast contra lista proibida (`PROPOSAL_`, `ANTHROPIC`, `API key`, `Unauthorized`, `.sql`, `HEALTH_`, `{"error"`) | e2e |
| INV-15 | Identidade visual: tokens `--edn-*` inalterados; nenhum hex fora dos tokens em componentes novos | lint de CSS (`stylelint` ou script) | `globals.css` |

## 2. Suítes por domínio (ligadas ao `26`, coluna "Teste de regressão")

| Suíte | Cobre (IDs do 03/26) | Casos principais | Tipo |
|---|---|---|---|
| R-01 Acesso | F-001..F-007 | login e-mail; Google (após validar callback); reset; redirectTo | e2e |
| R-02 Perfil | F-008..F-016, F-180 | salvar anamnese; % de completude com e sem peso; exclusão de conta com erro simulado **não desloga** | e2e + API |
| R-03 Navegação | F-017..F-019, novas entradas | 22 rotas por URL; barra inferior; "+"; gaveta com voltar/Esc/`inert`; título por tela; "Atualizações" ausente na web; `/app/debug/health` restrito | e2e + axe |
| R-04 Início | F-020..F-032 | um CTA; uma próxima ação; "hoje" às 23h59 BRT; cards abrem ações; erro por bloco; skeleton | e2e com relógio falso |
| R-05 Treinos | F-033..F-045, F-066..F-068, F-145, F-148, F-179, F-189 | criar com geração; prévia editável; edição inline grava e versiona; ⋯ trocar/remover/duplicar/mover; excluir plano com texto correto; importar respeita objetivo/descanso; favoritos | e2e + API |
| R-06 Execução | F-046..F-065, F-190 | série em 2 toques; última vez; RIR três respostas; técnica por botão; descanso pausar/±; salvar no plano grava `target_rir` planejado e técnica; desconforto não duplica; offline | e2e |
| R-07 Histórico | F-069, F-070 | filtros; excluir sessão com confirmação e desfazer; volume/recordes recalculados | e2e + API |
| R-08 Calendário | F-071..F-075, F-191..F-198 | mês/semana/dia; cores por família; registrar com data de ontem; agendar série em 6 interações; escopo; "toda a série" reagenda de fato; "É a mesma" em ocorrência virtual; arrastar por toque | Playwright multisport existente + novos |
| R-09 Cardio | F-076..F-093, F-199..F-201, F-209 | manual com data/hora e modalidade; lixeira no Histórico; detalhe por modalidade; GPS descartar com confirmação; calorias iguais no resumo e no salvo | e2e |
| R-10 Nutrição | F-094..F-115, F-177, F-178, F-202..F-208 | 2ª abertura limpa; refeição do horário; recentes; Enter; fração; retroativo; editar no histórico; banner de nova meta aplica via POST; ajustar/pausar meta (se aprovado); metas iguais em Hoje/Plano/Coach IA; decisão só com dados mínimos | e2e + API + `test-food-search` |
| R-11 Evolução | F-116..F-129, F-168, F-176 | peso mais recente com data/fonte; `body_weight_logs` no gráfico; uma projeção no nível 1; taxa sem ×2; Twin rotulado; Recuperação | e2e + unit |
| R-12 Condições | F-130..F-134, F-170..F-175 | upload acessível por teclado; LGPD em diálogo; editar condição; aviso na execução (se aprovado) | e2e + axe |
| R-13 Dados | F-135..F-139 | confirmar conflito é lido por todas as telas; "está correto" na quebra de tendência libera o alvo; método e histórico | API + e2e |
| R-14 Coach | F-140..F-149, F-187 | roteador ativo (sem `agentHint` forçado); cartões persistem; entradas contextuais; resposta estruturada; ações novas pelo portão; nunca "✅ Aplicado" sem aplicar | e2e com IA mockada |
| R-15 Comunidade | F-150..F-158 | desafios não perdidos em falha da IA; equipes sem duplo envio; skeleton termina offline | e2e |
| R-16 Sistema/offline | F-159..F-167, F-186, F-210 | fila por usuário; pendente por item; SW limpo no logout; permissões em contexto e recuperáveis; Dispositivos mostra estados; OTA só Android | e2e + manual no aparelho |

## 3. O que roda quando

| Gatilho | Suítes |
|---|---|
| Cada PR | unit (`npm test`), `test-food-search`, lint, INV-14, INV-15, axe nas telas tocadas |
| Fim de cada onda (`28`) | suítes R-xx da onda + todas as INV + teste manual no APK (ondas 2, 4, 6) |
| Antes de publicar OTA/APK | tudo + `25` R2 |

## 4. Testes manuais obrigatórios no aparelho (não automatizáveis aqui)

1. Voltar do Android em sheet, gaveta, detalhe, execução e corrida.
2. Health Connect: conceder permissão parcial → Dispositivos mostra o que falta → conceder → sincronizar.
3. Login Google no APK (validar H-007).
4. Notificação de fim de descanso em segundo plano.
5. TalkBack: Início, treino-dia, execução, registrar peso.
6. Rede instável: registrar peso, refeição e série offline; reconectar; conferir que nada duplicou.

## 5. Dados de teste

Fixtures sintéticas em `e2e/fixtures/ux-evolution/`: usuário com bio antiga (89 kg) + pesagem nova (85 kg) no mesmo dia e em dias diferentes; plano com 3 dias; série recorrente com override; refeições de 7 dias; conexões Strava e Health Connect simuladas. **Nenhum dado de usuário real** entra no repositório.
