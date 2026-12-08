# 18 — Onboarding, perfil, permissões e padrões de interação

**Resumo.** Hoje não existe onboarding: quem se cadastra cai no Início e descobre, só ao tentar criar um plano, que precisa de 80 % de anamnese, sem saber quais campos faltam. O peso, que vale pontos nessa conta, é só leitura no Perfil, então a anamnese trava em 75 %. As permissões do Android são pedidas todas de uma vez no primeiro uso e, se a pessoa recusa, nunca mais são oferecidas. Confirmações destrutivas usam `window.confirm` nativo em 11 lugares e há 6 bottom sheets implementados à mão. Este documento propõe um onboarding progressivo em 3 níveis, permissões em contexto, estados vazios com ação e um padrão único de confirmação com desfazer, sem remover nenhum dado que alimenta prescrição ou segurança. Também lista defeitos de conta e offline encontrados no caminho (login Google sem callback, falso "conta excluída", desafios apagados antes da IA).

Evidência em `main@dd873e5`. Nada foi executado; itens marcados "validar" precisam de reprodução.

---

## 1. Situação atual

### 1.1 Entrada no app

| Etapa | O que acontece | Evidência |
|---|---|---|
| Cadastro | Nome, e-mail, senha, confirmar. Sucesso → `window.location.href = "/app/dashboard"`. Sem tela "confirme seu e-mail". Termos só em texto, sem link nem checkbox. | `src/app/(auth)/register/page.tsx:51, 172` |
| Login | Sempre vai para `/app/dashboard`; o `redirectTo` do middleware é ignorado. | `login/page.tsx:53`; `middleware.ts:12` |
| Login Google | `signInWithOAuth` com `redirectTo=/app/dashboard`. **Não existe rota `/auth/callback`**; o único `exchangeCodeForSession` é o do reset de senha. No WebView Android o Google bloqueia OAuth embutido. **P0 provável, validar.** | `login/page.tsx:56-66`; `register/page.tsx:54-61`; `middleware.ts:9-14` |
| Primeiro acesso | Início com "Vamos montar seu plano" e checklist "Primeiros passos" (Perfil configurado · Peso registrado · Plano criado · Primeiro treino). Sem wizard, sem gate. | `src/app/app/dashboard/page.tsx:155-229`; `app/layout.tsx:21-25` |
| Anamnese | 5 abas no Perfil (Básico, Objetivos, Experiência, Rotina, Saúde), Salvar no topo e no fim. | `src/app/app/perfil/page.tsx` |
| Gate | Criar plano e gerar treino exigem `profile_completion_pct ≥ 80` (HTTP 412 `profile_incomplete`). O banner âmbar não lista o que falta. | `treinos/page.tsx:201-205, 296-310`; `api/generate-workout/route.ts:140-147` |
| Contradição | O Perfil diz "Abaixo de 80 %, o gerador e o Coach avisam que as recomendações são menos precisas". O gerador **bloqueia**. | `perfil/page.tsx:436` vs `generate-workout/route.ts:142-147` |
| Trava de 75 % | Peso vale pontos nos blocos 1 e 2 da pontuação. O Perfil mostra o peso só leitura com link "Atualizar peso" que cai na bioimpedância (ver `11`). Sem peso, o máximo é 75 %. O teto geral da fórmula é 90 % (18 de 20 pontos). | `supabase/migrations/20261201_v10_profile_completion_row.sql:15-41`; `perfil/page.tsx:533-543` |

### 1.2 Dados da anamnese: o que alimenta o quê

Nenhum destes campos pode ser removido do produto. A proposta muda **quando** e **como** são pedidos, não **se**.

| Campo | Pontua na completude? | Alimenta | Nível proposto |
|---|---|---|---|
| Sexo, idade, altura, peso | Sim | Prescrição (TMB, cargas iniciais), segurança | **Obrigatório** (primeiro valor) |
| Objetivo principal | Sim | Prescrição, nutrição | **Obrigatório** |
| Nível, anos de treino | Sim | Prescrição | **Obrigatório** |
| Frequência semanal, duração | Sim | Prescrição, calendário | **Obrigatório** |
| Local, equipamentos | Sim | Geração do plano | **Obrigatório** |
| Limitações (`limitations`, `limitation_description`, `forbidden_exercises`) | Sim (`limitations not null`) | **Segurança** (geração, `pre-workout-check`) | **Obrigatório**, com resposta explícita "não tenho" |
| Horas de sono, estresse | Sim | Recuperação, prontidão | Recomendado (pode vir depois, com lembrete) |
| Objetivo estético, prioridades musculares | Sim (parcial) | Prescrição fina | Recomendado |
| Bioimpedância | Sim (2 pontos, ou 1 pelo peso) | Nutrição (TMB medida) | Opcional |
| `preferred_time` | Não | Lembrete Android | Opcional, pedido no contexto da notificação |
| `dietary_pattern`, `food_restrictions`, refeições/dia | Não | Nutrição | Recomendado, pedido ao abrir Nutrição |
| Cardio: frequência e tipos | Não | Cardio, calendário | Recomendado, pedido ao abrir Cardio |
| Favoritos / não gosto | Não | Geração do plano | Opcional |
| `physical_conditions` confirmadas | Não | **Segurança** (geração, `pre-workout-check` SF-03) | Entrada própria em Condições; convidado no onboarding |
| Toggles técnicos (5) | Não | Prescrição | Opcional (Nível 3) |
| Privacidade e notificações | Não | Ranking, lembretes | Opcional, em contexto |

### 1.3 Permissões Android

| Situação | Evidência |
|---|---|
| Uma tela no primeiro uso pede tudo: localização (inclusive background), notificações, Health Connect. | `src/components/edn/first-launch-permissions.tsx:30, 57-60` |
| "Agora não" e o X gravam `edn_perms_done=1`. Nunca mais pergunta. Só `/app/debug/health` permite reconceder, e essa rota não tem link. | `first-launch-permissions.tsx:71`; `debug/health/page.tsx` |
| Permissão de localização só faz sentido ao iniciar corrida; Health Connect só ao importar do relógio; notificação só ao ativar lembrete. | `running-tracker.tsx`; `cardio/page.tsx:260-399`; `perfil/page.tsx:730-744` |

### 1.4 Estados vazios atuais

| Tela | Texto | Ações oferecidas | Evidência |
|---|---|---|---|
| Início | "Vamos montar seu plano" + checklist de 4 itens | 4 links | `dashboard/page.tsx:189-229` |
| Treinos | Estado vazio com "Novo Plano" e "Importar ficha" | 2 | `treinos/page.tsx:324` |
| Plano sem exercícios | "Montar com Coach EDN" / "Adicionar Exercício" | 2 | `treinos/[id]/page.tsx:445, 536` |
| Calendário | "Nenhum plano programado" / "Nenhum treino neste dia" | Registrar / Agendar no painel do dia | `calendario/page.tsx:558-559` |
| Nutrição | "Meta ainda não definida"; "Nada registrado hoje ainda."; aba Plano manda tocar "+ Refeição", **botão que não existe** | 1 (Registrar refeição); 0 na aba Plano | `nutricao/page.tsx:381, 887, 1169-1220`; `today-meals.tsx:55` |
| Evolução (bio) | "Registrar agora" | 1 | `evolucao/page.tsx:856` |
| Coach | "Nenhuma conversa ainda" + briefing | chips de sugestão | `ia/page.tsx:332-338` |
| Ranking | "Ainda não há ranking neste período / Conclua treinos para aparecer" | 0 | `ranking/page.tsx` |
| Equipes | "Você ainda não está em uma equipe" | Criar / Entrar com código | `equipes/page.tsx` |
| Desafios | "Nenhum desafio pessoal" | Sugerir desafios | `desafios/page.tsx` |
| Feed | "Nada no feed ainda" | Ver equipes / Treinos | `feed/page.tsx` |
| Condições | lista vazia | Adicionar condição / Enviar documento | `condicoes/page.tsx` |
| Central de Dados | "Carregando…" como estado | 0 | `dados/page.tsx:91` |
| Histórico | lista vazia | 0 | `historico/page.tsx` |
| Exercícios | sem resultado da busca | 0 | `exercicios/page.tsx` |

### 1.5 Padrões de interação inconsistentes

**11 `window.confirm` nativos** (aparecem como alerta do sistema no WebView, sem estilo, sem desfazer): `cardio/page.tsx:1035`, `condicoes/page.tsx:79` (consentimento LGPD!), `condicoes/page.tsx:127`, `equipes/page.tsx:131`, `evolucao/page.tsx:465`, `ia/page.tsx:278`, `executar/page.tsx:263, 998, 1347`, `medical-exams.tsx:43, 66`. Só a exclusão de conta usa confirmação digitada (`perfil/page.tsx:172-173`).

**6 bottom sheets manuais** com `role="dialog"` e comportamentos diferentes (Esc, voltar do Android, focus trap): `calendario/page.tsx:761`, `cardio/page.tsx:1318`, `ia/page.tsx:459`, `executar/page.tsx:1455`, `calendar/activity-sheets.tsx:42`, `calendar/activity-enrich-sheet.tsx:83`. Radix Dialog em 5 telas. Modal de condição sem `role`, Esc ou focus trap (`condicoes/page.tsx:214-219`).

**Desfazer** existe só no cardio (`cardio/page.tsx:160`). Treinos, refeições, agendamentos, condições e peso: exclusão sem volta.

**Toast** `sonner` em `top-right` (`app/layout.tsx:78-87`), cobrindo o header no celular.

### 1.6 Defeitos de conta, comunidade e offline encontrados no caminho

| # | Sev. | Defeito | Evidência |
|---|---|---|---|
| 1 | P0 (validar) | Login Google sem rota de callback; middleware descarta `?code=`. | `login/page.tsx:58-61`; `middleware.ts:9-14` |
| 2 | P1 | Exclusão de conta: com 500/401/207 a UI mostra erro **e mesmo assim** faz `signOut` + `push('/')`. A pessoa acha que excluiu. | `perfil/page.tsx:374-389`; `api/delete-account/route.ts:88-93` |
| 3 | P1 | "Sugerir desafios" desativa os ativos **antes** de chamar a IA; se falhar, somem. "Sugerir outros" descarta sem confirmar. | `api/generate-challenges/route.ts:40-42, 104`; `desafios/page.tsx:211-213` |
| 4 | P1 | Offline ou sem sessão: `if (!user) return` antes de `setLoading(false)` → skeleton infinito em Ranking, Equipes, Desafios, Conquistas, Feed; Condições com "Carregando…" eterno. | `ranking:42-43`, `equipes:47-48`, `desafios:64-65`, `conquistas:50-51`, `feed:100-101`, `condicoes:66-70` |
| 5 | P1 | Fila offline global, sem escopo de usuário. Após trocar de conta, linhas do usuário anterior batem em RLS, são classificadas como "retry" e ficam pendentes para sempre. | `lib/offline-queue.ts:9, 83-88, 131` |
| 6 | P2 | Service worker guarda HTML de páginas autenticadas e pré-cacheia `/app/dashboard`; não limpa no logout. | `public/sw.js:3-10, 45-54, 76-86` |
| 7 | P1 | Desconforto no treino insere uma linha a cada toque em severidade e a cada troca de região (duplica), fora da fila offline. | `executar/page.tsx:152-160, 1089, 1093` |
| 8 | P2 | `/app/atualizacoes` na web: `currentBuild` nulo vira 0, qualquer release aparece como "Nova versão" e termina em erro. Item no menu da web. | `update-manager.tsx:70, 95`; `nav-config.ts:39` |
| 9 | P2 | Toggles "Desafio perto do prazo" e "Subiu de nível" são salvos mas nenhum código os consome. | `perfil/page.tsx:740-741` |
| 10 | P2 | Equipes: criar sem loading (duplo envio), `leaveTeam` ignora erro, dono que sai deixa a equipe sem dono, subtítulo promete feed e desafios de equipe que não existem. | `equipes/page.tsx:91-110, 130-137, 152` |
| 11 | P2 | XP de desafio concedido no cliente (ler + update em `user_xp`). | `desafios/page.tsx:147-163` |
| 12 | P2 | Cadastro com confirmação de e-mail ligada volta para `/login` sem explicar. | `register/page.tsx:51` |

---

## 2. Proposta

### 2.1 Onboarding progressivo em 3 níveis

**Princípio:** primeiro valor em menos de 3 minutos; o resto chega quando faz sentido. Nenhum dado é removido; o que é obrigatório para prescrever e para segurança continua obrigatório antes de gerar o primeiro plano.

| Nível | Quando | O que pede | Resultado imediato |
|---|---|---|---|
| **Nível 1 · Essencial** (4 telas, barra de progresso) | Logo após cadastro | 1) Sexo, idade, altura, **peso** (campo editável aqui). 2) Objetivo principal e nível. 3) Frequência, duração, local, equipamentos. 4) **Segurança**: "Tem alguma dor, lesão ou limitação?" com "Não tenho" explícito; se sim, descrição + convite a abrir Condições. | Início já mostra "Seu primeiro treino está pronto para montar" e o botão "Montar plano" habilitado. |
| **Nível 2 · Recomendado** (cards no Início e lembretes contextuais) | Primeira semana, ou ao abrir o módulo | Sono e estresse (ao abrir Evolução ou no fim do 1º treino); padrão alimentar e restrições (ao abrir Nutrição); cardio praticado (ao abrir Cardio ou Calendário); objetivo estético e prioridades musculares (ao abrir o plano). | Cada resposta melhora a precisão e o card diz o quê melhorou. |
| **Nível 3 · Avançado** (Perfil) | Quando a pessoa quiser | Toggles técnicos, favoritos/não gosto/proibidos, bioimpedância, privacidade, notificações, horário preferido. | Mantém tudo que existe hoje. |

**Gate de 80 %:** mantido como regra do motor, mas a tela passa a mostrar **a lista do que falta** ("Faltam: peso, limitações") com link direto para cada campo, em vez de só a porcentagem. O texto do Perfil é corrigido para dizer que o gerador **não monta** o plano abaixo de 80 %.

**Pular:** só os Níveis 2 e 3 têm "Concluir depois". O Nível 1 pode ser interrompido e retomado, com o progresso salvo.

### 2.2 Permissões Android em contexto

| Permissão | Pedida quando | Se recusada |
|---|---|---|
| Localização (foreground + background) | Ao tocar "Iniciar corrida" pela primeira vez, com explicação de 1 frase | Corrida segue sem GPS (só tempo); card "Ativar GPS" visível na tela de corrida |
| Health Connect | Ao tocar "Importar do relógio" ou "Conectar relógio" | Card "Conectar relógio" permanece na tela Cardio e em Perfil › Dispositivos |
| Notificações | Ao ativar "Lembrete de treino" ou ao fim do primeiro treino ("Quer lembrete para o próximo?") | Toggle fica desligado, com "Ativar" ao lado |

Tela única de "Permitir tudo" é removida. Nova seção **Perfil › Dispositivos e permissões** lista cada permissão com estado e botão "Permitir" (hoje só em `/app/debug/health`). `edn_perms_done` deixa de ser definitivo.

### 2.3 Estados vazios: padrão único

Componente `EmptyState` (ver `19`) com: ícone, título em uma linha, frase de contexto, **2 a 3 ações** (primária, secundária, link de aprendizado). Textos propostos:

| Tela | Título | Ações |
|---|---|---|
| Treinos | "Nenhum plano ainda" | Montar com o Coach · Importar ficha · Criar do zero |
| Plano sem exercícios | "Dia sem exercícios" | Montar com o Coach · Adicionar exercício |
| Calendário (dia) | "Nada neste dia" | Registrar atividade · Agendar · Ver semana |
| Nutrição (hoje) | "Nenhuma refeição hoje" | Registrar refeição · Repetir ontem · Minhas refeições habituais |
| Nutrição › Plano | "Plano ainda não gerado" | Gerar plano · Conversar com o Coach (remover a referência ao "+ Refeição") |
| Evolução | "Sem registros de peso" | Registrar peso · Importar bioimpedância |
| Histórico | "Nenhum treino concluído" | Ir para Treinos · Ver plano |
| Exercícios (busca) | "Nenhum exercício com esse nome" | Limpar filtros · Pedir ao Coach |
| Ranking | "Ranking vazio neste período" | Fazer o treino de hoje · Ver equipes |
| Central de Dados | "Ainda sem dados suficientes" | Registrar peso · Conectar relógio |
| Offline (qualquer lista) | "Sem conexão" | Tentar de novo · Ver o que está salvo no aparelho |

### 2.4 Padrão único de confirmação e desfazer

| Tipo de ação | Padrão | Exemplo |
|---|---|---|
| Reversível (remover exercício, excluir refeição, cancelar agendamento, excluir sessão) | **Sem confirmação prévia**; toast com **Desfazer** por 6 s (soft delete ou reinserção) | "Exercício removido · Desfazer" |
| Irreversível de pequeno porte (excluir plano, excluir corrida definitivamente, remover condição) | `ConfirmDialog` com título, consequência em 1 frase, botão destrutivo rotulado | "Excluir plano 'ABC'? As sessões já feitas ficam no histórico." |
| Irreversível de grande porte (excluir conta, apagar desafios ativos, substituir todos os exercícios) | `ConfirmDialog` com **digitação** ou **checkbox** explícito; nunca marcado por padrão | "Substituir os 18 exercícios atuais?" com checkbox desmarcado |
| Consentimento (LGPD, foto de laudo, foto de refeição) | Folha própria com texto completo e "Concordo", **nunca** `window.confirm` | `condicoes/page.tsx:79` migra para folha |

Todos os 11 `window.confirm` migram para `ConfirmDialog`; os 6 bottom sheets manuais migram para `BottomSheet` (ver `19`). Esc, voltar do Android e focus trap ficam no componente, não em cada tela.

### 2.5 Feedback imediato

- Toast `bottom-center` no celular (acima da barra inferior), `top-right` no desktop.
- Toda gravação mostra o valor gravado ("Peso registrado: 85,0 kg · hoje").
- Falha mostra a causa em linguagem simples e um botão de ação ("Sem conexão · Salvo no aparelho · Ver pendentes"). Nunca `error.message` cru (lista no `19` §6).
- Carregamento: skeleton da forma final, nunca "Carregando…" como texto único; `loading.tsx` e `error.tsx` por rota.

---

## 3. Propostas numeradas

| # | Problema | Evidência | Causa | Solução | Benefício | Impacto | Esforço | Risco | Preservado | Mockup | Critério de aprovação |
|---|---|---|---|---|---|---|---|---|---|---|---|
| O-01 | Sem onboarding; gate de 80 % descoberto só ao tentar criar plano | `app/layout.tsx:21-25`; `treinos/page.tsx:201-205` | Fluxo nunca desenhado | Nível 1 em 4 telas após cadastro, retomável | Primeiro plano em < 3 min | Alto | G | Médio: tela nova | Todos os campos, fórmula de completude, gate 412 | 21 §J-ONB, 22 §A-ONB, 23 /onboarding | 90 % dos testers chegam a "Montar plano" sem ajuda (`25`, tarefa T1) |
| O-02 | Porcentagem sem lista do que falta | `treinos/page.tsx:296-310`; `perfil/page.tsx:436` | Banner só mostra % | Listar campos faltantes com link; corrigir texto do Perfil | Fim do "não tô sabendo" no gate | Alto | P | Baixo | Regra de 80 % | 21 §J-ONB-3 | Banner lista ≥ 1 campo quando < 80 % |
| O-03 | Peso só leitura no Perfil trava em 75 % | `perfil/page.tsx:533-543`; migração `v10_profile_completion_row.sql:19-23` | Peso canônico só na Evolução | Campo de peso editável no Nível 1 e no Perfil, gravando pela folha de peso (`11` §6) | Completude atingível | Alto | P | Baixo | Fontes de peso (decisão no `11`) | 22 §A-PESO | Perfil com peso chega a ≥ 80 % |
| O-04 | Permissões pedidas fora de contexto e recusa permanente | `first-launch-permissions.tsx:30, 57-60, 71` | Opt-out definitivo | Pedir em contexto; seção "Dispositivos e permissões" no Perfil | Mais concessões, recuperação possível | Alto (Android) | M | Baixo | Plugins, workflow do APK | 22 §A-PERM | Permissão recusada pode ser reconcedida sem debug |
| O-05 | Estados vazios sem ação ou com ação inexistente | `nutricao/page.tsx:887`; `ranking`, `historico`, `dados` | Textos ad hoc | `EmptyState` com 2–3 ações em todas as telas (tabela §2.3) | Sempre há próximo passo | Médio | M | Baixo | Conteúdo das telas | 21/22 §ESTADOS | Nenhuma tela com estado vazio sem ação |
| O-06 | 11 `window.confirm`, 6 sheets manuais, desfazer só no cardio | §1.5 | Sem componente compartilhado | `ConfirmDialog`, `BottomSheet`, toast com Desfazer (§2.4) | Consistência, menos erro | Alto | M | Baixo | Lógica de exclusão | 21/22 §PADRÕES | Zero `window.confirm` no `src` |
| O-07 | Consentimento LGPD via `window.confirm` | `condicoes/page.tsx:79` | Atalho | Folha de consentimento com texto completo e registro da aceitação | Conformidade legível | Alto | P | Baixo | Texto legal | 22 §A-LGPD | Aceite registrado com data |
| O-08 | Cadastro sem link de termos/privacidade nem tela "confirme seu e-mail" | `register/page.tsx:51, 172` | Omissão | Links + checkbox; tela intermediária se confirmação estiver ligada | Clareza | Médio | P | Baixo | Fluxo de signUp | 21 §J-AUTH | Links funcionam; tela aparece quando aplicável |
| O-09 | Toast cobre o header no celular | `app/layout.tsx:80` | Posição única | `bottom-center` no mobile | Legibilidade | Baixo | P | Nenhum | sonner | 22 §PADRÕES | Toast não sobrepõe header nem barra |
| O-10 | Sem seção de dispositivos/unidades no Perfil | `perfil/page.tsx` (ausente) | Escopo | Seção "Dispositivos" (Health Connect, Strava com desconectar, Mi Fitness via HC) e "Unidades" (kg/lb, km/mi) | Status visível (ver `15`) | Médio | M | Baixo | Integrações | 22 §A-DISP | Última sync e estado visíveis |

### Defeitos (corrigir independentemente da reformulação)

| # | Defeito | Evidência | Correção mínima | Severidade |
|---|---|---|---|---|
| O-D1 | Login Google sem callback | `login/page.tsx:58-61`; `middleware.ts:9-14` | Rota `/auth/callback` com `exchangeCodeForSession`; no Android, abrir OAuth no navegador do sistema e voltar por App URL. **Validar antes.** | P0 provável |
| O-D2 | Falso "conta excluída" | `perfil/page.tsx:374-389` | Interromper o fluxo quando a API não retornar 200; mostrar o motivo | P1 |
| O-D3 | Desafios apagados antes da IA | `api/generate-challenges/route.ts:40-42` | Chamar a IA primeiro; desativar só com sucesso; confirmar "Sugerir outros" | P1 |
| O-D4 | Skeleton infinito offline / sem sessão | 6 telas listadas em §1.6 | `setLoading(false)` + `ErrorState` com "Tentar de novo" | P1 |
| O-D5 | Fila offline sem escopo de usuário | `lib/offline-queue.ts:9, 83-88` | Chave por `user_id`; RLS tratado como permanente | P1 |
| O-D6 | SW guarda HTML autenticado | `public/sw.js:45-54, 76-86` | Não cachear `/app/*` HTML; limpar caches no logout | P2 |
| O-D7 | Desconforto duplicado a cada toque | `executar/page.tsx:152-160, 1089` | Gravar só ao confirmar; usar `insertOrQueue` | P1 |
| O-D8 | Atualizações na web | `update-manager.tsx:70, 95`; `nav-config.ts:39` | Esconder item e check fora do Android | P2 |
| O-D9 | Toggles de notificação sem consumidor | `perfil/page.tsx:740-741` | Esconder até implementar, ou implementar | P2 |
| O-D10 | Equipes: duplo envio, erro ignorado, dono órfão | `equipes/page.tsx:91-110, 130-137` | Loading no botão; tratar erro; impedir saída do único dono | P2 |
| O-D11 | XP de desafio no cliente | `desafios/page.tsx:147-163` | Mover para RPC/trigger (**mudança funcional, exige aprovação**) | P2 |

---

## 4. Classificação

**Só visual:** O-09.
**Interação:** O-01, O-02, O-04, O-05, O-06, O-07, O-08, O-10.
**Defeitos:** O-D1 a O-D10.
**Mudança funcional (exige aprovação):** O-03 (depende da decisão de fonte de peso no `11` §6.3); O-D11 (regra de XP sai do cliente); qualquer alteração na fórmula de completude (não proposta).

## 5. O que NÃO muda

Fórmula de `profile_completion_pct` e o limite de 80 %; campos da anamnese e seu uso pelos motores; `physical_conditions` e `pre-workout-check`; plugins Android e workflow de APK; RLS; gamificação (XP, conquistas, ranking); textos legais, apenas o lugar onde aparecem.
