# 05 — Auditoria de jornadas (atual × proposta)

**Convenções.** Contagem em **interações** (toque/clique; digitar um campo conta 1; rolar não conta) a partir do **Início**, no celular. "Atual" vem do código em `main@dd873e5` (relatórios das seis frentes); "Proposta" vem dos documentos 09–18 e do protótipo `23`. A meta do brief é −40 % de etapas nas jornadas críticas, peso em ≤ 3 interações, acesso à edição em ≤ 2. As 15 jornadas são as mesmas do plano de teste `25` e dos mockups `21`/`22`.

## 1. Tabela-resumo

| J | Jornada | Atual | Proposta | Δ | Meta atingida? | Doc |
|---|---|---|---|---|---|---|
| J01 | Entender o que fazer hoje | 0 toques, mas 6 ações e 5 notas concorrentes | 0 toques, 1 CTA + 1 próxima ação | qualitativo | sim (1 decisão por tela) | 10 |
| J02 | Atualizar só o peso | 5 + digitação (via bioimpedância) | 3 (card Peso → digitar → Salvar) | −40 % | **sim (≤ 3)** | 11 |
| J03 | Registrar refeição (texto) | 5 + digitação | 3 + digitação (recentes/horário pré-selecionado) | −40 % | sim | 14 |
| J04 | Criar plano com exercícios | 7–8 | 4 (criar já com geração; ativar no fim) | −45 % | sim | 12 |
| J05 | Mudar as reps de um exercício | 9 (excluir e recriar) | 2 (tocar no valor → ajustar) | −78 % | **sim (≤ 2)** | 12 |
| J06 | Registrar uma série na execução | 3 (usar sugestão → RIR → registrar) | 2 (sugestão pré-aplicada → registrar; RIR opcional em linha) | −33 % | parcial | 12 |
| J07 | Excluir um treino realizado | inexistente | 3 (Histórico → ⋯ → Excluir sessão → confirmar) | novo | sim | 12 |
| J08 | Agendar "funcional toda terça e quinta às 19h" | 11–12 | 6 ("+" → Agendar → modalidade → dias → hora → Agendar) | −48 % | sim | 13 |
| J09 | Registrar atividade de ontem (manual) | 6–7 (Calendário) ou impossível no Cardio (sem data) | 4 ("+" → Registrar atividade → modalidade → data/duração → Salvar) | −40 % | sim | 13, 15 |
| J10 | Confirmar nova meta nutricional | inexistente na Nutrição | 2 (banner "Nova meta calculada" → Aplicar) | novo | sim | 14 |
| J11 | Corrigir uma refeição já salva | só quantidade (3) | 3 (tocar → editar qualquer campo → Salvar), com desfazer | igual, mais completo | sim | 14 |
| J12 | Ver se o relógio sincronizou | só em /app/debug/health (URL digitada) | 2 (Mais → Dispositivos) | novo | sim | 15 |
| J13 | Responder "estou evoluindo?" | 1 (Evolução) + ler 4 motores | 2 (Mais → Evolução) com 1 resposta no topo | igual em toques, −3 motores | sim | 16 |
| J14 | Trocar um exercício | 3 + digitar pedido + esperar IA | 3 (⋯ → Trocar → escolher) | −tempo de IA | sim | 12, 17 |
| J15 | Do cadastro ao primeiro plano | cadastro → Início → Mais → Perfil → 5 abas → Salvar → Treinos → Novo → … (≈ 18) | cadastro → 4 passos obrigatórios → "Gerar meu primeiro plano" (≈ 9) | −50 % | sim | 18 |

## 2. Detalhe por jornada

### J01 — Entender o que fazer hoje
**Atual.** Início mostra: cabeçalho "Hoje: X" (calculado em UTC), chips, 4 cards não clicáveis, card "Treino de Hoje" (calculado no fuso local, pode divergir), Semana, Central do Atleta com NBA + limitador + "Seu momento" + AOS, Briefing com `todayAction`, Status de treinamento, Composição corporal, dois `<details>`. Até 6 "próximas ações" e 5 pontuações. Dois CTAs "Iniciar treino". `dashboard/page.tsx:189-339`; `athlete-central.tsx:91-164`.
**Proposta.** Ordem fixa: (1) "Hoje" com um só CTA; (2) **uma** "Sua próxima ação" (vence a NBA por prioridade; o briefing vira texto de apoio); (3) 4 cards clicáveis; (4) semana; (5) "Ver análise completa" recolhido com EDN 360, prontidão e camadas em linguagem natural. Um só cálculo de "hoje" (fuso do aparelho). Ver `10`.

### J02 — Atualizar só o peso
**Atual (5 + digitação).** Mais → Perfil → "Atualizar peso" → (abre Evolução na aba Bioimpedância) → "Registrar" → formulário de 11 campos → digitar → Salvar. Alternativas não sinalizadas a 4–5 toques, sem recálculo. `perfil/page.tsx:540-542`; `evolucao/page.tsx:301,601`.
**Proposta (3).** Card "Peso" do Início (ou "+" → Registrar peso) → digitar → Salvar. Toast com Desfazer; aviso de diferença grande com Confirmar; "Recalcular metas?" com pré-visualização. Ver `11` §6.

### J03 — Registrar refeição por texto
**Atual (5 + digitação).** Mais → Nutrição → "Registrar refeição" → digitar → tocar "Texto" (acima do campo) → Confirmar. Refeição padrão sempre "Almoço". `meal-logger.tsx:57,500,504`.
**Proposta (3 + digitação).** Nutrição na barra (ou "+" → Registrar refeição) → refeição do horário pré-selecionada, recentes/favoritos no topo → digitar e Enter (ou tocar um recente) → Confirmar. Ver `14`.

### J04 — Criar plano com exercícios
**Atual (7–8).** Treinos → Novo Plano → nome → Criar (plano vazio, continua na lista) → Editar plano → Montar com Coach EDN → Confirmar e adicionar (+ Ativar se for o 2º). `treinos/page.tsx:195-243`; `[id]:445,761`.
**Proposta (4).** Treinos → Novo → nome (dias/objetivo visíveis e editáveis) → "Montar com Coach" na mesma tela → prévia **editável** → Confirmar (plano já ativo, com opção "manter o atual ativo"). Ver `12`.

### J05 — Mudar as reps de um exercício
**Atual (9).** Treinos → Editar plano → aba do dia → lixeira → Adicionar Exercício → buscar → selecionar → digitar → Adicionar. Perde a ordem e o vínculo com o histórico. `[id]/page.tsx:199-214, 486-533`.
**Proposta (2).** Tocar em "3 × 8–12" → ajustar com ± ou teclado (salva ao sair do campo, com Desfazer). Reordenar por arrastar ou "Mover". Validações e versão de plano preservadas. Ver `12` T-01.

### J06 — Registrar uma série
**Atual (3).** "Usar sugestão" → RIR → "Registrar série". Sem "última vez". Técnica só por toque longo. `executar/page.tsx:1238-1306`.
**Proposta (2).** Sugestão já preenchida (editável) → "Concluir série"; "quantas repetições ainda conseguiria" em linha com três respostas e "não sei"; "última vez: 40 kg × 10" visível; técnica por botão; descanso com motivo, pausar e ±. Ver `12`.

### J07 — Excluir um treino realizado
**Atual.** Não existe (`historico/page.tsx`; calendário também não).
**Proposta (3).** Histórico → ⋯ na sessão → "Excluir sessão" → confirmar (diálogo padrão com consequência: "remove volume e recordes desta sessão dos gráficos") + Desfazer por 8 s. **Mudança funcional: exige aprovação** (nova operação sobre `workout_sessions`). Ver `12`.

### J08 — Agendar recorrência
**Atual (11–12).** Mais → Calendário → dia → Agendar → buscar "funcional" → Funcional → hora → duração → ☑ Repetir → Semanal → Ter → Qui → Término → Agendar. `activity-sheets.tsx:146-257`.
**Proposta (6).** "+" → Agendar → modalidade (recentes primeiro) → dias da semana (chips) → hora → Agendar. Frase de confirmação "Funcional toda terça e quinta às 19h, 60 min, sem data de fim" com "ajustar" para intensidade/local/objetivo/término/flexibilidade. Local e objetivo preservados em série (correção). Ver `13`.

### J09 — Registrar atividade de ontem
**Atual.** Calendário: 6–7 toques (dia → Registrar → família → modalidade → Registrar), sem distância/FC. Cardio: 4–5 toques, com distância/FC, **sem data/hora** (impossível registrar ontem). Dois catálogos diferentes.
**Proposta (4).** "+" → Registrar atividade → modalidade (78, busca + recentes) → data/hora (padrão agora) + duração (+ distância/FC/RPE recolhidos) → Salvar. Um só formulário. Ver `13`/`15`.

### J10 — Confirmar nova meta nutricional
**Atual.** Texto "O novo cálculo (Y kcal) aguarda sua confirmação" sem botão; o componente que confirma só é renderizado no Cardio. `nutrition-autopilot.ts:500`; `autopilot-card.tsx:155-167`.
**Proposta (2).** Banner na Nutrição "Nova meta calculada: 2.350 → 2.180 kcal (peso atualizado)" → Aplicar / Manter a atual. O cálculo não muda; só a confirmação aparece onde o usuário está. Ver `14`.

### J11 — Corrigir uma refeição salva
**Atual (3, limitado).** Lápis → quantidade → ✓. Só hoje; só quantidade; histórico só leitura; sem desfazer. `today-meals.tsx:32-55`.
**Proposta (3).** Tocar na refeição → folha de edição completa (alimento, quantidade, unidade com conversão, preparo, refeição, data/hora) → Salvar com Desfazer. Edição no histórico de 7 dias: **mudança funcional, exige aprovação**. Ver `14`.

### J12 — Ver se o relógio sincronizou
**Atual.** Nenhuma tela pública; estado só em `/app/debug/health` (sem link, sem guarda). Sync roda em `console.info`. Strava só dentro do modal de importação (fecha na web).
**Proposta (2).** Mais → "Dispositivos e sincronização": Health Connect (conectado · última sync · permissões faltando → "Conceder"), Strava (conectado · último sync · Sincronizar agora · Desconectar), Mi Fitness via Health Connect, pendentes e falhas em linguagem simples. Ver `15`.

### J13 — "Estou evoluindo?"
**Atual.** Evolução: 4 cards, "Seu momento atual", "Estado atual do atleta", linha do tempo, Twin, 8 abas; **quatro motores de projeção** visíveis; termos "Lean Bulk", "BF", "Matriz Performance × Composição", "Digital Twin". Sem aviso de frescor do peso.
**Proposta.** Topo com uma resposta: "Evoluindo: +2,1 kg de massa magra em 8 semanas · atenção: proteína abaixo da meta em 5 de 7 dias · dados de peso atualizados hoje". Um motor de projeção no nível 1; os demais no nível 3. Recuperação como seção própria. Ver `16`.

### J14 — Trocar um exercício
**Atual (3 + IA).** Coach → digitar "troca o supino por…" → esperar → Aplicar. `workout-actions.ts:129-157`.
**Proposta (3).** Na tela do treino: ⋯ → Trocar → escolher alternativa (mesmo grupo, respeitando restrições) → pronto, com Desfazer. O caminho pelo Coach continua existindo e passa pelo mesmo portão. Ver `12`.

### J15 — Do cadastro ao primeiro plano
**Atual (≈ 18).** Cadastro (4 campos) → Início com "Primeiros passos" → Mais → Perfil → 5 abas (≈ 20 campos; peso não editável, trava em 75 %) → Salvar → Treinos → Novo Plano → nome → Criar → Editar plano → Montar com Coach → Confirmar. Gate de 80 % sem lista do que falta; texto contradiz o bloqueio (412).
**Proposta (≈ 9).** Cadastro → 4 passos obrigatórios (sexo/idade/altura/peso · objetivo · nível/frequência · limitações — os dados que alimentam prescrição e segurança) com barra de progresso e "o que falta" → "Gerar meu primeiro plano" → prévia → Confirmar. Recomendado e opcional ficam para depois, com lembrete contextual. Ver `18`.

## 3. Jornadas secundárias auditadas (sem mudança de contagem, só correção)

| Jornada | Problema atual | Correção | Doc |
|---|---|---|---|
| Importar ficha de treino | objetivo e descanso fixos; +2 toques para ativar | respeitar a ficha; ativar na própria tela | 12 |
| Importar bioimpedância | boa (campos incertos, revisão obrigatória) | manter; só tirar o papel de "atualizar peso" | 11, 16 |
| Cancelar agendamento com escopo | boa | manter; corrigir "toda a série" no reagendamento | 13 |
| Registrar condição física por laudo | LGPD via `window.confirm`; input inacessível | diálogo padrão; input acessível | 18 |
| Excluir conta | falso sucesso em erro | não deslogar em erro | 18 |
| Fila offline | pendentes invisíveis por item; fila global | item "pendente" nas listas; escopo por usuário | 18 |

## 4. Como as contagens serão verificadas

As contagens "proposta" valem para o protótipo `23`. No plano de teste `25`, cada tarefa registra interações e tempo reais com usuários; os números acima são a meta, não um resultado.
