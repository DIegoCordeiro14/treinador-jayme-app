# 04 — Auditoria de UX/UI: app atual × APEX V13

Referência: `main` @ `524ccd3`, 01/12/2026. Fontes: capturas reais do app com a conta de teste sintética (`comparisons/current/`, 412 e 1440 px), capturas das 112 jornadas do protótipo V13 (`comparisons/v13/`), auditorias `01`, `03`, `03a`, `06`/`07` e a validação automatizada do V10 (`scripts/v10/audit-screens.mjs`).

## 1. Veredito sobre o APEX V13

O V13 é uma boa direção de **atmosfera** (superfícies Midnight/Slate mais profundas que o zinco atual, tipografia forte, cards respirando), mas não é uma especificação de produto utilizável:

| Problema | Evidência | Consequência |
|---|---|---|
| 81 de 112 jornadas usam o mesmo molde (3 métricas + 3 linhas + campos "Revisar") | V13-31 a V13-112: "Contexto: Exemplo / Estado: Revisar / Origem: Simulado" (`comparisons/v13/android/045.jpg`) | Não comunica fluxo, hierarquia nem decisão de interface para quase 3/4 das jornadas |
| Nenhum estado além do "preenchido" | Nenhuma das 112 tem vazio, carregando, erro, offline, conflito, permissão negada ou sessão expirada (`03`, §4) | As partes mais difíceis do produto ficam sem desenho |
| Toda ação termina num toast "demonstrativa" | JS do protótipo, `action()` | Não há fluxo de confirmação, desfazer ou retorno |
| Navegação diferente da real | Barra inferior V13: Hoje/Treinos/Cardio/Coach/Perfil; real: Início/Treinos/Coach/Evolução/Mais | Mudaria a memória muscular de quem já usa o app, sem justificativa |
| Execução de treino fraca | V13-06: sem tabela de séries, CTA no topo longe dos campos, campos numéricos genéricos | A tela mais usada do app ficaria pior que a atual |
| 15 jornadas inventam funcionalidades sem marcar | V13-81 a 85 (raio-X), 90, 94, 100, 109, 110, 20, 43, 50, 51, 53 | Risco de prometer recursos que exigem backend, LGPD e aprovação |
| Dados mostrados que não existem | Detalhe do exercício com "última carga/histórico", detalhe de corrida com parciais por km | Expectativa falsa |
| Animação de exercício esquemática e incorreta | V13-06: boneco com braços abrindo lateralmente para "rosca direta" | Viola a própria regra da spec ("não é instrução técnica") |
| Cobertura funcional | 0 de 167 funcionalidades reais COMPLETAS; 109 parciais, 44 ausentes, 10 inadequadas (`02`) | Não serve como base de implementação |

## 2. Problemas do app atual que o redesign precisa resolver

Priorizados por impacto no atleta. P0 = risco de dano/dado errado; P1 = atrito alto ou confiança; P2 = qualidade; P3 = evolução.

| # | Problema | Onde | Prioridade |
|---|---|---|---|
| 1 | Coach aplica 25 tipos de ação **sem confirmação na tela** (só instrução no prompt), inclusive `add_physical_condition` com `user_confirmed: true` | `api/ai-coach/route.ts`, `workout-actions.ts` | **P0** |
| 2 | Bioimpedância importada antiga vira "hoje" (sem campo de data; `measured_at default CURRENT_DATE`) | `evolucao/page.tsx` diálogo de bioimpedância | P1 |
| 3 | Refeição por foto: o atleta confirma **sem ver calorias**; o alimento da IA é trocado em silêncio pelo 1º resultado da busca; preparo (×1,5 kcal) invisível | `meal-logger.tsx` | P1 |
| 4 | Laudo médico e foto de refeição vão para IA externa **sem consentimento na tela** (dado sensível, LGPD) | `condicoes`, `meal-logger` | P1 |
| 5 | Fila offline descarta em silêncio registros recusados (ex.: sessão expirada) | `offline-queue.ts` | P1 |
| 6 | Preferências de notificação são salvas mas **nada é entregue** (plugin não instalado no build) | `perfil`, CI | P1 |
| 7 | Mídia de exercício: 0/134 animações; 35 links são *busca* do YouTube; na execução o toque abre o YouTube **fora do app** no meio do treino | `exercise-card.tsx`, `executar/page.tsx` | P1 |
| 8 | Massa magra usada no lugar de massa muscular em projeções | `evolucao` | P1 |
| 9 | Fotos e documentos são gravados e **nunca exibidos de volta** (sem URL assinada); sem limite de tipo/tamanho nos buckets | storage `meal-photos`, `medical-docs` | P2 |
| 10 | Sem histórico editável de refeições (não dá para corrigir/excluir) | `nutricao` | P2 |
| 11 | Restrições aplicadas pelo motor, mas a tela não mostra **o que foi bloqueado** no treino | `condicoes`, gerador | P2 |
| 12 | Duas árvores de rotas (`src/app/app` e legado `src/app/(app)` com 17 páginas compiladas) | build | P2 |
| 13 | 14 componentes, 4 hooks e 3 stores sem uso; 4 APIs sem chamador | `01` | P3 |
| 14 | Nutrição com LCP de 3,2 s (CPU 4×) e 31–53 chamadas de API por tela | `scripts/v10/perf.mjs` | P2 |

## 3. Revisão crítica da identidade APEX

### 3.1 Paleta — medições (WCAG 2.x, contraste relativo)

| Par | Contraste | Resultado |
|---|---|---|
| Ice #F2F6F9 sobre Midnight / Slate | 16,30 / 13,28 | AA/AAA |
| Muted #A9BAC8 sobre Midnight / Slate | 8,90 / 7,25 | AA |
| Volt #C8FA75 sobre Midnight | 14,67 | AA |
| Midnight sobre Volt (texto do CTA) | 14,67 | AA |
| Laranja EDN #FF7A18 sobre Midnight / Slate | 6,79 / 5,53 | AA |
| **Borda APEX #354452 sobre Slate** | **1,44** | **falha 1.4.11** (precisa ≥ 3:1 em bordas de campos) |
| **Borda de campo APEX #536574 sobre Midnight** | **2,94** | **falha 1.4.11** |
| Proposta V14 #6B7F90 sobre Slate / Midnight | 3,48 / 4,27 | passa |

Distância perceptual (ΔE CIE76) em visão normal × **deuteranopia** (Machado 2009, severidade 1):

| Par | Normal | Deuteranopia |
|---|---|---|
| Volt × Atenção #F5BA78 | 54,0 | **15,9** |
| Laranja EDN × Âmbar #F2B84B (V10 atual) | 38,5 | **13,8** |
| Laranja EDN × Perigo #F06464 (V10) | 42,5 | 37,8 |
| Laranja EDN × Perigo proposto #FF6B8A | 58,4 | 52,2 |
| Volt × Progresso #63D9C5 | 59,5 | 60,0 |

**Conclusões:**
1. Os textos do APEX passam com folga. O problema está nas **bordas** (campos quase invisíveis) — corrigido no V14 com o token `--line-strong #6B7F90`.
2. **Com Volt ou com laranja, "Atenção" se confunde com a cor da marca para daltônicos.** Não existe paleta que resolva só com cor: o V14 adota a regra "estado nunca só por cor" (ícone + rótulo sempre) e afasta Perigo da marca (rosa #FF6B8A).
3. Volt (#C8FA75) é verde-amarelado: lido como "positivo", confunde **CTA com estado de sucesso**. No tema Volt do V14, "sucesso" passa a teal.

### 3.2 Volt × Laranja EDN — recomendação

**Problema da proposta V13:** substitui a identidade laranja (Bloco 03: "Substituir a identidade laranja, inclusive gráficos, splash e ícones"), o que contradiz a própria instrução de preservar a identidade comercial do Coach EDN. Verde-limão neon também é a cor de destaque mais comum em apps de treino hoje, então diferencia menos.

**Solução recomendada (V14):** manter **Laranja EDN** como cor da marca e adotar do APEX as **superfícies Midnight/Slate**, o texto Ice e a família semântica (cardio azul, recuperação lilás, nutrição teal). O protótipo traz o **tema Volt** como alternativa navegável (botão no topo) para você decidir vendo as telas.

| | Laranja EDN (recomendado) | Volt (alternativa) |
|---|---|---|
| Reconhecimento da marca | mantém (logo, APK, splash, V10 já tokenizado) | perde; exige novo ícone/splash |
| Contraste do CTA | 6,79:1 | 14,67:1 |
| Confusão com estado | âmbar de atenção (resolvido por ícone + rótulo) | sucesso verde (resolvido mudando sucesso para teal) e atenção |
| Custo técnico | baixo: troca de tokens de superfície | médio: tokens + todos os ícones de marca |
| Risco | baixo | marca menos distinta no segmento |

### 3.3 Tipografia, densidade e hierarquia
- Manter o título itálico extra-negrito (traço da marca EDN) só em H1/H2; corpo 15 px, secundário 13, legenda mínima **12 px** (o V13 usa 11–12 px com cinza baixo em vários rótulos).
- Números sempre tabulares, vírgula decimal, unidade menor e separada (`84,6 kg`, `6:09 /km`).
- Densidade: no celular, **uma decisão por tela** (Hoje → próxima ação; Treino → próxima série). Análises vão para `details`/abas — padrão validado no V10 (dashboard −34% de altura).
- Cards: o V13 empilha cards de mesmo peso visual. O V14 usa 3 níveis: `hero` (decisão), `card` (contexto), `flat` (detalhe).

### 3.4 Navegação
- **Manter** a barra inferior real (Início · Treinos · Coach · Evolução · Mais) e o **modo imersivo** na execução e na corrida. O V13 trocava "Evolução" por "Cardio" e "Mais" por "Perfil", escondendo Nutrição, Saúde e Comunidade sem caminho claro.
- Web: barra lateral agrupada por domínio (Hoje, Treino, Endurance, Nutrição, Corpo, Saúde, Coach e dados, Comunidade, Conta, Sistema); trilho de ícones entre 761 e 1100 px; conteúdo até 1360 px (1520 px em ≥ 1600).

### 3.5 Durante o treino
- O registro de série é o momento de maior concentração: campos com passos de ±2,5 kg / ±1 rep de 52 px, RIR por toque, botão principal fixo no alcance do polegar, "Desfazer" no aviso de sucesso, mídia recolhida por padrão e **nunca** abrindo fora do app.
- O descanso mostra só: tempo, próxima série (carga × reps × RIR), −15/+30 s e motivo do descanso.

## 4. Experiência Web × Android (resumo; detalhe em `10`)
- **Web** (≥ 1024 px): duas colunas (decisão à esquerda, contexto à direita), tabelas completas, gráficos maiores, comparação lado a lado (antes × depois, bioimpedâncias, versões do plano), atalhos de teclado e foco visível.
- **Android** (360–412 px): uma coluna, bottom sheets (fecham com o voltar), alvos ≥ 44 px (52–56 px no treino), modo imersivo, tela ativa na corrida, permissões explicadas antes do pedido, câmera/galeria/arquivo com alternativa sempre disponível.
