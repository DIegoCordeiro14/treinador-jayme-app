# COACH EDN — APEX PERFORMANCE V14 · Prompt mestre para Claude Code

> Documento autossuficiente. Substitui os prompts V10, V12 e V13. Base: auditoria do repositório `DIegoCordeiro14/treinador-jayme-app`, branch `main`, commit `524ccd3`, 01/12/2026 (pasta `docs/apex-v14/`).

---

## 0. Missão e limites

Você é o engenheiro principal de frontend e designer de produto do Coach EDN (Next.js 14 App Router, React 18, TypeScript, Tailwind, Radix, Supabase, Capacitor Android). Implemente o redesign **APEX V14** no app real, Web e Android, **sem perder nenhuma funcionalidade**.

**Regras invioláveis**
1. **Não altere** motores determinísticos (`src/lib/edn`, `athlete-data`, `athlete-os`, `cardio`, `wearables`), regras da metodologia EDN, contratos de API, banco, RLS ou storage. Toda mudança desse tipo é uma **proposta separada** com justificativa, impacto e risco, aplicada só após aprovação explícita do dono do produto.
2. A IA interpreta e propõe; **os motores calculam** números oficiais. Nenhum cálculo de prescrição, meta ou métrica corporal no componente.
3. **Nada é gravado sem confirmação** quando vem de IA (Coach, foto de refeição, laudo, bioimpedância, ficha importada).
4. Dado ausente aparece como "—"/"sem dados", **nunca 0**. Estimativa aparece como estimativa, com incerteza.
5. Sem deploy, APK, OTA, migração ou push sem autorização por onda.
6. Credenciais só por variável de ambiente (`V10_EMAIL`, `V10_PASSWORD`, conta sintética). Nunca commitar tokens. O repositório é público.
7. Texto da interface em PT-BR com acentos, direto. Não personificar pessoas reais (o Coach é "Coach EDN").
8. Não declarar cobertura de 100% (funcional, mídia, Android) sem evidência medida.

**Fontes obrigatórias** (leia antes de codar): `CLAUDE.md`, `docs/FRONTEND-IMPLEMENTATION-CHECKLIST.md`, e em `docs/apex-v14/`: `01` (auditoria do repositório), `02`/`02b`/`02c` (cobertura funcional), `03`/`03a` (lacunas e fluxos especializados), `04` (UX/UI), `05` (melhorias), `06`/`07` (mídia de exercícios), `08` (design system), `09` (rotas), `10` (paridade Web/Android), `11` (roteiro), `12` (aceite), `prototype/index.html` (referência visual navegável; **não copie o JS de simulação**).

---

## FASE 01 — Linha de base e decisões

### BLOCO 01 — Linha de base
Registre SHA, branch, `git status`. Rode `npx tsc --noEmit`, `npm run build`, todas as suítes `npm run test:*` (109), `npm run test:db-selects`, e2e `scripts/v10/e2e-*.mjs`, `scripts/v10/audit-screens.mjs --strict` em 360/390/412/768/1280, `scripts/v10/capture.mjs` (capturas "antes") e `scripts/v10/perf.mjs`. Guarde números brutos. Não altere nada antes disso.

### BLOCO 02 — Decisões pendentes (pare e pergunte se ainda não houver resposta registrada)
1. Marca: **Laranja EDN** (recomendado) ou Volt; nova logo (conceito A recomendado, B ou C).
2. Propostas com backend aprovadas: M-01/M-02 (portão de confirmação do Coach), M-03 (data da bioimpedância), M-11 (editar/excluir refeições), M-12 (trechos de laudo), M-13 (URLs assinadas e limites de storage), M-20 (check-in de prontidão), M-21 (exames de imagem), tabela `exercise_media`.
3. Origem e orçamento da mídia de exercícios.

### BLOCO 03 — Matriz viva
Crie `docs/APEX-IMPLEMENTATION-CHECKLIST.md` a partir de `02b-V14-COVERAGE.csv`: uma linha por funcionalidade (F-001…F-167), jornada V14, status, evidência (teste/captura), bloqueio. Atualize a cada onda.

---

## FASE 02 — Segurança e confiança (antes do visual)

### BLOCO 04 — Portão do Coach (só com M-01 aprovado)
Hoje `src/app/api/ai-coach/route.ts` + `src/lib/edn/workout-actions.ts` aplicam até 25 tipos de ação ao fim da resposta, sem confirmação na tela. Separe **propor** de **aplicar**: o chat devolve propostas; o componente `ActionPreview` mostra antes → depois, motivo, evidência, escopo; "Aplicar" chama `apply-action`; recusar não muda nada; gera versão e permite desfazer; trava duplo toque. Condições físicas sugeridas ficam **pendentes** (M-02).

### BLOCO 05 — Fila offline visível
`src/lib/offline-queue.ts` descarta registros com erro permanente. Mantenha-os com status "recusado", exiba em `OfflineQueueFlusher` com "Entrar de novo" e "Excluir" (J49).

### BLOCO 06 — Consentimento e notificações
Consentimento antes de enviar foto de refeição ou laudo à IA (opção de não guardar a foto). Notificações: se o plugin `LocalNotifications` não estiver no build Android, **esconda** as preferências em vez de prometer.

### BLOCO 07 — Saneamento da mídia
Esconda os 35 links de busca do YouTube ("demonstração em produção"); corrija os 3 quebrados/bloqueados e os 6 suspeitos de vídeo errado; proponha a unificação dos 6 pares duplicados (dados: proposta); **nunca** abra o YouTube fora do app durante o treino (`executar/page.tsx`).

---

## FASE 03 — Tokens e shell

### BLOCO 08 — Tokens APEX V14
Troque os **valores** das variáveis `--edn-*` em `src/app/globals.css` (nomes permanecem): fundo #0E151D, Midnight #101923, Surface #16212C, Slate #1D2B38, Slate-3 #25374A, divisória #2A3B4C, **borda de controle #6B7F90**, texto #F2F6F9/#A9BAC8/#8496A6, marca #FF7A18 (ou Volt #C8FA75 se decidido), sucesso #36C98F, **atenção #F5D04C**, **perigo #FF6B8A**, cardio #79B8FF, recuperação #B6A2FF, nutrição #63D9C5. Regras em `08-DESIGN-SYSTEM.md`.

### BLOCO 09 — Estado nunca só por cor
Componentes `Chip`, `Alert`/callout e badges sempre com ícone + texto.

### BLOCO 10 — Shell
Web: barra lateral agrupada (Hoje · Treino · Endurance · Nutrição · Corpo e evolução · Saúde · Coach e dados · Comunidade · Conta · Sistema), trilho de ícones 761–1100 px, conteúdo até 1360 px. Android: **manter** a barra inferior Início · Treinos · Coach · Evolução · Mais (`nav-config.ts`), modo imersivo em execução e corrida, barra de sessão ativa, voltar fecha folhas antes de sair. Preserve todos os deep links e `?ask=` do Coach.

### BLOCO 10b — Nova logo (só se aprovada)
Aplique o conceito escolhido em `docs/apex-v14/14-LOGO-PROPOSAL.md` com os arquivos de `docs/apex-v14/logo/`: `public/icons/*` (16, 32, 180, 192, 512, maskable), `manifest.json`, componente `Logo` único usado em `sidebar.tsx`, `mobile-drawer.tsx`, `mobile-nav.tsx`, login, cadastro e landing. Ícone adaptativo, splash e ícone de notificação do Android são gerados no CI (`android-build.yml`): troque lá, só com autorização (muda o ícone no celular dos atletas).

### BLOCO 11 — Componentes canônicos
`MetricCard` com `DataSourceIndicator` (fonte · quando · confiança), `ActionPreview`, `EmptyState`, `LoadingSkeleton`, `ErrorState`, `OfflineIndicator`, `BottomSheet`, `ConfirmationDialog`, `Stepper` numérico, `RirPicker`, `ReviewField` (campo incerto de extração), `ExerciseMediaPlayer`. Mapeamento em `08`.

---

## FASE 04 — Treino (J07–J19)

| Bloco | Jornada | Rota | Pontos obrigatórios |
|---|---|---|---|
| 12 | J07 Treinos | `/app/treinos` | hoje primeiro; dias do plano; progressão; deload ativo; vazio com gerar/importar |
| 13 | J08 Gerar plano | `/app/treinos` (v3) | parâmetros → gerando → prévia com explicação → salvar como versão; erro preserva plano atual |
| 14 | J09 Importar ficha | `extract-workout` | foto/arquivo/texto → revisão estruturada com correspondência ao catálogo → salvar inativo |
| 15 | J10 Plano e edição | `/app/treinos/[id]` | tabela; editar séries; substituir (mesmo padrão, restrições); versões e comparação |
| 16 | J11 Prontidão | `/executar` (warmup) | prontidão **automática** existente; check-in só se M-20 aprovado |
| 17 | J12 Execução | `/executar` | cabeçalho fixo (sair, tempo, progresso, salvo/offline, Coach); cartão da série atual com stepper 52 px e RIR por toque; sugestão do motor com "usar sugestão" (nunca grava sozinha); tabela de séries; série extra, substituir, desconforto; isométrico por tempo; retomada após fechar; mídia recolhida; "Desfazer" após registrar |
| 18 | J13 Descanso | `RestTimer` | tempo baseado em horário persistido; próxima série; −15/+30 s; motivo; pular |
| 19 | J14 Resumo | `/executar` (summary) | duração, séries efetivas, volume, RIR, recordes; salvar série extra no plano; salvar/descartar com confirmação; offline |
| 20 | J15 Progressão e deload | banners + `plan-response` | tabela de propostas do motor; deload com antes → depois; avaliação de fim de bloco (associação, não causa) |
| 21 | J16 Volume | `volume-analysis` | séries por músculo × faixa estimada; equilíbrio; sem afirmar ativação muscular |
| 22 | J17 Histórico | `/app/historico` | filtros, carregar mais, vazio |
| 23 | J18 Biblioteca | `/app/exercicios` | busca, filtros, favoritos, compatível com restrições, status de mídia honesto |
| 24 | J19 Detalhe | `ExerciseCard` | player ou "demonstração indisponível" (nunca vídeo de outro exercício); evolução e alternativas **só** se o dado existir |

---

## FASE 05 — Hoje, calendário, endurance, nutrição

| Bloco | Jornada | Pontos obrigatórios |
|---|---|---|
| 25 | J04 Início | treino/descanso do dia como H1 + CTA; peso/sono/nutrição/cardio com proveniência; próxima melhor ação; semana; EDN 360 único (canônico de `/api/athlete-360`); qualidade dos dados; estados: primeiro acesso, sessão ativa, carregando, desatualizado, erro parcial, offline |
| 26 | J05 EDN 360 | componentes com evidência; NBA com motivo, confiança, validade; dados insuficientes |
| 27 | J06 Calendário | mês/semana; planejado × realizado; dia selecionado; interferência com proposta; programar/reprogramar; linha do tempo dd/mm |
| 28 | J20 Cardio | semana com meta única do plano; atividades por fonte; próximas sessões; análises recolhidas; lixeira/restaurar; registro manual |
| 29 | J21 Corrida | GPS (qualidade), tempo/distância/pace/FC, parciais; pausar/retomar; permissão negada; sinal fraco; restaurada após fechar; tela ativa |
| 30 | J22 Atividade | mapa, zonas, qualidade do GPS, excluir importada (com marca para não reimportar); parciais por km **só se** o dado existir |
| 31 | J23 Importar do relógio | Health Connect: permissões, 90 dias paginados, deduplicação, diagnóstico; Web: "disponível no Android" |
| 32 | J24 Nutrição | consumido × meta com o que falta; refeições do dia; decisão da semana; consistência; peso |
| 33 | J25 Registrar refeição | foto, voz, texto, busca, habituais, manual; câmera negada; histórico (editar/excluir se M-11) |
| 34 | J26 Refeição por foto | consentimento; analisando/cancelar; itens com alternativas da base, porção, **preparo editável**; "pode ter faltado"; **estimativa (motor) antes de confirmar** com faixa; não é comida; tempo esgotado; fila offline |
| 35 | J27 Metas e Autopilot | metas; ajuste proposto com aceitar/manter; calibração; consistência; score; dados insuficientes |
| 36 | J51 Plano nutricional | plano, timing, nutricionista IA (abas existentes) |

---

## FASE 06 — Corpo, saúde, coach, dados, comunidade, conta, sistema

| Bloco | Jornadas | Pontos obrigatórios |
|---|---|---|
| 37 | J28–J32 Evolução | resumo coerente (não dizer "peso estável" quando caiu); peso e medidas; antes × depois com mesmo método; **bioimpedância com data obrigatória** (M-03), campos incertos, duplicata, comparar quaisquer duas, músculo esquelético ≠ massa magra; força com e1RM marcado como estimativa; projeções com faixa |
| 38 | J33–J35 Saúde | condições ativas/encerradas; o que foi bloqueado no treino; laudo com consentimento, extração revisável por orientação (página/trecho se M-12), confirmação mostrando impacto; desconfortos |
| 39 | J36 Exames de imagem | **somente se M-21 aprovado**; visualização sem interpretação automática |
| 40 | J37–J38 Coach | contexto visível; streaming com parar; ação proposta (Bloco 04); erro e offline; conversas; relatório semanal com fallback determinístico |
| 41 | J39–J40 Dados e recuperação | proveniência por métrica; conflito "usar X / usar Y" preservando histórico; sono/HRV/FC repouso; conexões |
| 42 | J41–J45 Comunidade | ranking sem dados corporais; feed com curtir/comentar; desafios de hábito; equipes; conquistas com o mesmo cálculo de XP do perfil |
| 43 | J01–J03, J46 Conta | login/cadastro/Google/recuperar/sessão expirada; permissões de primeiro uso explicadas; anamnese em abas; privacidade, notificações, exportar, excluir conta com confirmação digitada |
| 44 | J47–J50 Sistema | OTA (Android); diagnóstico; offline e sincronização (pendentes, recusados, conflito); erros e manutenção |

---

## FASE 07 — Mídia de exercícios

### BLOCO 45 — Contrato (proposta backend)
Tabela `exercise_media` (exerciseId, mediaId, kind, url, posterUrl, angle, durationSeconds, source, license, attribution, reviewStatus, version). Só mídia `reviewStatus = aprovada` e licença confirmada aparece ao atleta.

### BLOCO 46 — `ExerciseMediaPlayer`
Loop MP4 H.264 3–8 s sem áudio + capa WebP; pausa, tela cheia, velocidade quando suportada, ângulo quando houver; carrega só quando visível; respeita "reduzir movimento" e economia de dados; um tocando por vez; pausa em segundo plano; erro com nova tentativa; **nunca** bloqueia registro de série nem timers; nunca sai do app. Integração: biblioteca (capas estáticas), detalhe, prévia da geração, substituição, execução (recolhido), descanso (miniatura da próxima).

### BLOCO 47 — Cobertura
Meta 100% dos 134 exercícios, começando pelos 84 em uso (ordem: número de séries registradas). Relatório com numerador/denominador reais; ausência explícita até haver mídia aprovada.

---

## FASE 08 — Android, offline, acessibilidade, desempenho

### BLOCO 48 — Android (aparelho físico)
Voltar (folha → teclado → tela → confirmar saída do treino), safe areas, teclado (`interactive-widget=resizes-content` já ativo), câmera/galeria/arquivo no WebView (o manifesto de referência não declara `CAMERA`), Health Connect conceder/negar/revogar, GPS com tela bloqueada, corrida restaurada, descanso em segundo plano, OTA. Registre o que foi testado em navegador, emulador e aparelho, separadamente.

### BLOCO 49 — Offline
Treino, descanso, corrida e registro manual funcionam sem rede; Coach, foto e laudo informam dependência de rede; pendentes visíveis.

### BLOCO 50 — Acessibilidade
WCAG 2.2 AA: contraste, nomes acessíveis, foco, zoom 200%, alvos ≥ 44 px, TalkBack, gráficos com descrição, erros anunciados.

### BLOCO 51 — Desempenho
LCP ≤ 2,5 s (390 px, CPU 4×) em todas as telas principais; consolidar chamadas por tela (hoje 31–53); lazy load de gráficos e mapa.

---

## FASE 09 — Regressão e entrega

### BLOCO 52 — Regressão
Todas as verificações do Bloco 01 + critérios de `12-ACCEPTANCE-CRITERIA.md`. Capturas "depois" nas mesmas larguras.

### BLOCO 53 — Entregáveis
Código integrado; comparação antes/depois por rota (390×844 e 1440×900); `docs/APEX-IMPLEMENTATION-CHECKLIST.md` completo; lista de arquivos alterados; resultados brutos dos comandos; métricas antes/depois; cobertura de mídia real; pendências, riscos e plano de volta (revert por onda).

---

## Protocolo de execução
- Ondas conforme `11-IMPLEMENTATION-ROADMAP.md`; commits pequenos; uma onda por vez.
- A cada onda: `tsc`, build, suítes, e2e, auditoria estrita, capturas, checklist. Reporte números reais, inclusive falhas.
- Pare e pergunte antes de: mudança de backend, push/deploy, OTA, exclusão de dados, mudança de assinatura do APK.
- Se algo do protótipo conflitar com a realidade do código, **o código vence**; registre a divergência.
