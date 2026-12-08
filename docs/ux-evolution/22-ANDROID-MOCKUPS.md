# 22 — Mockups Android

**Fonte das imagens:** `mockups/*-android.png`, capturadas do protótipo `23-CLICKABLE-PROTOTYPE.html` em 390 px de largura, escala 2×, modo Celular (`#/<tela>?mode=mobile`). O APK é um shell Capacitor que carrega a mesma Web (`docs/CAPACITOR-ANDROID.md`), então os mockups valem para o app instalado e para o navegador no celular.

**Limitação declarada.** Não houve captura do APK atual nem do site em produção nesta sessão (sem login e sem aparelho). Os "antes" vêm do código em `main@dd873e5`. Comportamentos nativos (botão voltar, teclado numérico, vibração, notificação de fim de descanso) estão descritos, não demonstrados.

**Fixo em todas as telas Android**

```
┌──────────────────────────────────┐
│ ‹ Título da tela        ✦   🔔   │  ← cabeçalho com título real
│                                  │
│  conteúdo                        │
│                                  │
│                             (+)  │  ← botão global de registro
├──────────────────────────────────┤
│ ⌂      🏋      📅      🍽     ≡  │  ← Início · Treinos · Calendário · Nutrição · Mais
└──────────────────────────────────┘
```

- Barra inferior de 5 itens, 56 px de altura, rótulos sempre visíveis. Substitui "Início · Treinos · Coach · Evolução · Mais" (`bottom-nav.tsx:11-16`). Coach fica no cabeçalho de toda tela e em botões contextuais; Evolução fica em "Mais" e nos cards do Início.
- Botão "+" (56 px) abre a central de ações rápidas. Hoje não há FAB; o único elemento global é a barra de sessão ativa, mantida.
- O ☰ do cabeçalho some: havia duas entradas para o mesmo menu (`header.tsx:21`, `bottom-nav.tsx:48`).
- Botão voltar do Android: fecha folha/menu aberto antes de voltar de tela (já há tratamento no drawer e no tracker; estender às folhas).
- Modo imersivo na execução: cabeçalho e barra somem (comportamento atual em `mobile-nav.tsx:23`, preservado).
- Área segura: `pb-safe`/`pt-safe` existentes.

---

## J01 · Início
`mockups/J01-inicio-android.png` · estados: `S01-inicio-vazio-android.png`, `S02-inicio-carregando-android.png`, `S03-inicio-erro-android.png`, `S04-inicio-offline-android.png`

```
┌ Quarta, 8 de dezembro    Semana 3 de 4 ┐
│ Hoje: Treino A · Peito e costas        │
│ [   Iniciar treino   ] [Ver treino]    │
└────────────────────────────────────────┘
┌ Sua próxima ação                       ┐
│ Registrar seu peso de hoje [Registrar] │
│ Por que isso agora?                    │
└────────────────────────────────────────┘
┌ Peso 89,0 kg ┐ ┌ Nutrição 1420/2450 ┐
│ 12/10 · bio  │ │ Proteína 98/170 g  │
└──────────────┘ └────────────────────┘
┌ Sono 7h12    ┐ ┌ Cardio 9,4 km      ┐
└──────────────┘ └────────────────────┘
┌ Sua semana  6● 7● [8] 9○ 10 11○ 12   ┐
▸ Ver análise completa
```

Uma rolagem curta responde o dia. **Antes:** 12 blocos sequenciais, 2 CTAs, cards não clicáveis, Central do Atleta sem skeleton com layout shift (`athlete-central.tsx:46,75`). **Preservado:** tudo que estava no Início continua acessível em "Ver análise completa" ou nas telas de destino.

## J02 · Registrar peso (folha inferior)
`mockups/J02-registrar-peso-android.png`

Folha com um campo numérico grande (teclado `inputmode="decimal"`), data e hora de hoje, "Ajustar data", aviso de diferença grande, Salvar de 56 px. Três interações: tocar no card → digitar → Salvar. Depois: toast com Desfazer e folha "Peso registrado" (Está correto? / Ver nova meta). **Antes:** 5 toques até um formulário de 11 campos (`11`, seção 3).

## J03 · Ações rápidas (folha do "+")
`mockups/J03-acoes-rapidas-android.png`

Grade 2×4 com alvos de 72 px: Peso, Refeição, Atividade feita, Agendar atividade, Bioimpedância, Condição ou exame, Perguntar ao Coach. Reutiliza fluxos existentes.

## J04 · Treinos
`mockups/J04-treinos-android.png`

Plano ativo em destaque, dias como itens de 56 px, botões Histórico e Biblioteca, menu do plano. "Outros planos" recolhido. **Antes:** biblioteca e histórico a 2 toques dentro de "Mais".

## J05 · Treino do dia (edição inline)
`mockups/J05-treino-dia-edicao-inline-android.png`, `J05b-treino-dia-menu-android.png` · estados: `S05-treino-vazio-android.png`, `S06-treino-erro-android.png`, `S07-treino-offline-android.png`

```
┌ 1. Supino reto com barra           ⋯ ┐
│ Peito                                 │
│ Séries      Repetições   Descanso     │
│ [−] 4 [+]   [ 8–12 ]     [−] 90 [+]   │
└───────────────────────────────────────┘
```

Steppers de 40 px (44 px de área de toque) para usar com uma mão; o campo de repetições abre teclado numérico. Menu "⋯" com Trocar, Duplicar, Mover, Observação, Remover (vermelho). Remover → folha de confirmação → toast "Exercício removido [Desfazer]". **Antes:** lixeira de 14 px sem rótulo e sem confirmação (`treinos/[id]/page.tsx:509-511`).

## J06 · Trocar exercício
`mockups/J06-trocar-exercicio-android.png`

Folha inferior com busca e lista de compatíveis. Mesmo componente na execução, com o aviso "vale só para hoje".

## J07 · Execução e descanso
`mockups/J07-execucao-android.png`, `J07b-descanso-android.png`

Tela sem cabeçalho nem barra (imersiva). Barra de progresso do exercício, cronômetro, pausar. Steppers de 56 px para carga e repetições, pergunta "Quantas repetições você ainda conseguiria?" em chips, "Concluir série" de 56 px fixo. Descanso em tela cheia: tempo em 72 px, motivo em uma frase, −15 s / Pausar / +30 s / Pular. Vibração e notificação de fim de descanso mantidas (`rest-timer.tsx:84-103`). **Antes:** `executar/page.tsx` com RIR 0–4 e "Não sei estimar", "Sugestão EDN … (Top Set)", "confiança N%", timer sem pausa.

## J08 · Histórico
`mockups/J08-historico-android.png`, `J08b-historico-menu-android.png`

Chips de filtro, itens com menu "⋯" e "Excluir sessão" com confirmação e desfazer.

## J09 · Calendário
`mockups/J09-calendario-mes-android.png` · estado: `S12-calendario-vazio-android.png`

Abas Mês / Semana / Dia; no Mês, pontos coloridos por família (cheio = feito, vazado = planejado) com legenda; painel do dia logo abaixo da grade com Registrar e Agendar (hoje o painel fica abaixo sem rolagem automática, `calendario/page.tsx:553-658`; na proposta a aba Dia resolve e, no Mês, tocar o dia rola até o painel). Reagendar por arrastar fica só no Web; no Android usa o menu (hoje o drag HTML5 não funciona por toque, `:534`).

## J10 · Agendar com recorrência
`mockups/J10-agendar-recorrencia-android.png`

Chips de modalidade, dias da semana em chips de 44 px, hora, frase em linguagem natural, "Mais opções" recolhido, botão Agendar de 56 px. Cerca de 6 toques para "funcional toda terça e quinta" (hoje 11–12).

## J11 · Nutrição e registro
`mockups/J11-nutricao-android.png`, `J11b-registrar-refeicao-android.png` · estados: `S08-nutricao-vazio-android.png`, `S09-nutricao-carregando-android.png`, `S10-nutricao-erro-android.png`, `S11-nutricao-offline-android.png`

Nutrição vira item da barra inferior (hoje a 2 toques em "Mais", `nav-config.ts:23`). Card Hoje com anel e CTA de 56 px; folha de registro com tipo pré-selecionado, Recentes/Favoritos, itens com fonte, fração consumida, total e Confirmar. Foto abre a câmera pelo fluxo atual (consentimento na primeira vez preservado). Offline: "salvo no aparelho" e rascunhos (preservados).

## J12 · Cardio e Dispositivos
`mockups/J12-cardio-android.png`, `J12b-dispositivos-android.png`

KPIs por modalidade em 2 colunas, botão "Gravar atividade" (tracker GPS nativo preservado; passa a aceitar bike e caminhada), lista com origem e "Confirmar" para modalidade incerta. Dispositivos: Health Connect com "Sincronizar agora", permissões e desconectar; Strava; Mi Fitness via Health Connect; pendências; dados no aparelho. A tela de permissões do primeiro uso passa a oferecer "reconceder" aqui (hoje "Agora não" é permanente, `first-launch-permissions.tsx:57-60`).

## J13 · Evolução
`mockups/J13-evolucao-android.png`

Quatro cards de resposta em 2×2, abas reduzidas (Peso e corpo, Força, Volume, Recuperação), gráfico com origem por ponto, composição corporal e projeções recolhidas.

## J14 · Coach contextual
`mockups/J14-coach-contextual-android.png`

Chips de contexto, resposta estruturada, cartão de ação com Aplicar/Recusar, campo de mensagem fixo acima da barra, botão de voz. O ícone ✦ do cabeçalho de qualquer tela abre o Coach já com o contexto daquela tela.

## J15 · Perfil e onboarding
`mockups/J15-perfil-onboarding-android.png`, `J15b-onboarding-passo-android.png`

Perfil com os três blocos e "Completar peso" abrindo a folha de peso. Onboarding em passos curtos com chips, barra de progresso e "Concluir depois". **Antes:** 5 abas e dois botões Salvar; sem lista do que falta.

## J16 · Mais
`mockups/J16-mais-android.png`

Lista agrupada: Acompanhamento, Inteligência, Comunidade, Configurações (com "Atualizações do app" só aqui, no Android). Substitui a gaveta de 18 itens.

## J17–J18 · Central de Dados e busca
`mockups/J17-central-dados-android.png`, `J18-busca-global-android.png`

A busca global é opcional no Android (acessível por "Mais"); a prioridade móvel é o botão "+".

---

## Interações nativas a preservar ou adicionar

| Interação | Hoje | Proposta |
|---|---|---|
| Botão voltar | Fecha gaveta e trata no tracker | Também fecha folhas, menus e descanso antes de sair da tela |
| Teclado numérico | Parcial | `inputmode` em peso, carga, repetições, quantidade |
| Vibração | Só no fim do descanso (`navigator.vibrate`) | Igual, mais um toque curto ao concluir série (opcional) |
| Notificação de fim de descanso | Existe | Preservada |
| Permissões | Tudo de uma vez no primeiro uso, sem reconceder | Pedir no contexto (GPS ao gravar, Health Connect em Dispositivos) e reconceder em Dispositivos |
| Atualização do APK | Tela em Conta, aparece no Web | Só em "Mais" do Android |
| Offline | Pílula global | Pílula global + banner por tela + marcação "pendente" por item |
