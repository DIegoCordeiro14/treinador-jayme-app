# 19 — Design system, linguagem e microcopy

**Resumo.** A identidade Volt (verde-limão sobre Midnight) fica. O que muda é a disciplina: hoje `orange` e `lime` são remapeados para a cor da marca, então avisos saem na mesma cor do botão principal; há 238 textos de 10 px abaixo do mínimo que o próprio APEX V14 definiu; o botão padrão tem 40 px; sobraram sombras e gradientes do laranja antigo; e não existe componente compartilhado para estado vazio, erro, skeleton, bottom sheet ou confirmação. Este documento fixa tokens, escala, alvos, componentes canônicos, regras de carregamento/offline e um glossário que traduz todo jargão exibido para linguagem natural. Reaproveita o APEX V14 `08-DESIGN-SYSTEM.md` onde ele já decidiu algo e só registra o que foi feito ou não.

Evidência em `main@dd873e5`.

---

## 1. Tokens

### 1.1 Atuais (`src/app/globals.css:18-28`, `tailwind.config.ts:14-26`)

| Token | Valor | Uso |
|---|---|---|
| `--edn-primary` (Volt) | `#C8FA75` | CTA, foco, marca |
| `--edn-on-primary` | `#101923` | texto sobre Volt |
| `--edn-success` (teal) | `#63D9C5` | sucesso, treino feito |
| `--edn-danger` | `#FF6B8A` | erro, destrutivo |
| `--edn-warning` | `#F5D04C` | atenção |
| `--edn-cardio` | `#79B8FF` | família cardio |
| `--edn-recovery` | `#B6A2FF` | recuperação |
| Superfícies Midnight | zinc/slate/gray remapeados | fundo e cards |
| Fonte | Inter; h1/h2 900 itálico, h3 800 itálico (`globals.css:221-230`) | títulos |

### 1.2 Problemas encontrados

| # | Problema | Evidência | Efeito |
|---|---|---|---|
| T1 | `orange-*` e `lime-*` remapeados para Volt | `tailwind.config.ts:145-157, 197-209` | "Working −N%" e "Carga −N%" (atenção) saem na cor do CTA (`athlete-central.tsx:24, 91, 142, 145`; `three-layer-panel.tsx:76, 95`) |
| T2 | 238 ocorrências de `text-[10px]` e 1 de `text-[9px]` | busca global | Abaixo do mínimo de 12 px do APEX `08:40` |
| T3 | `Button` default 40 px, `sm` 32 px | `components/ui/button.tsx:26-28` | Cada tela compensa com `min-h-[…]` |
| T4 | Resquícios laranja `rgba(212,133,58)` em `glow-blue`, `glow-blue-sm`, `gradient-card`, keyframe `pulseRing` | `tailwind.config.ts:355-358, 372, 375-376`; usado em `workout-today-card.tsx:105` | Cor fora da identidade; nomes "blue" não correspondem a nada |
| T5 | Hex fixos fora dos tokens | `.section-label` `#546E7A` (`globals.css`); vários componentes | Contraste não controlado |
| T6 | `--line-strong` e `--surface*` do APEX não implementados | busca sem resultado | Bordas de controle sem token |
| T7 | `ui/card.tsx`, `tooltip.tsx`, `scroll-area.tsx` sem uso | — | Tooltip existia para explicar jargão e nunca foi usado |

### 1.3 Decisões

- **DS-01** Remover o remapeamento de `orange`/`lime` para Volt. Volt só via `edn.primary`. Atenção sempre `edn.warning`; perigo sempre `edn.danger`. **Regra APEX mantida: estado nunca só por cor** (ícone ou texto junto).
- **DS-02** Criar `--edn-line` (`#2A3744`) e `--edn-line-strong` (`#6B7F90`, do APEX) para bordas; `--edn-surface-1/2/3` para níveis de card.
- **DS-03** Apagar `glow-blue*`, `gradient-card`, `pulseRing` laranja; substituir por `glow-primary` com Volt a 25 %.
- **DS-04** `.section-label` passa a usar `text-zinc-400` (token), não hex.

---

## 2. Tipografia e escala

| Papel | Tamanho / peso | Uso |
|---|---|---|
| Display | 32 px / 900 itálico | Métrica principal da tela (peso de hoje, tempo da série) |
| H1 | 24 px / 900 itálico | Título de tela (um por tela, via `PageHeader`) |
| H2 | 20 px / 800 itálico | Seção |
| H3 | 16 px / 700 | Card |
| Corpo | 16 px / 400 | Texto |
| Secundário | 14 px / 400 | Apoio |
| Legenda | **12 px mínimo** / 500 | Rótulos, proveniência, datas |
| Números de desempenho | `tabular-nums` | Carga, reps, tempo |

**DS-05** Migrar os 239 `text-[10px]`/`text-[9px]` para `text-xs` (12 px). Onde não couber, redesenhar o card, não encolher o texto.

**Espaçamento:** base 4 px; cards com 16 px interno; 12 px entre cards no celular, 16 px no desktop; seções separadas por 24 px.

**Alvos de toque (DS-06):** 44 × 44 px mínimo em tudo; **52–56 px** nos controles da execução de treino (concluir série, ±, pausar); `Button` default passa a 44 px, `sm` a 40 px só para desktop, `lg` 52 px. Lista dos alvos abaixo de 44 px hoje está no `20` §3.

---

## 3. Componentes canônicos

Os existentes em `ui/` (button, dialog, skeleton, tabs, select, badge, avatar, input, label, progress, separator, action-card) ficam. Faltam os abaixo; cada um substitui implementações ad hoc listadas.

| Componente | Substitui | Contrato |
|---|---|---|
| **`PageHeader`** | Header fixo "Coach EDN" sem título (`header.tsx:33`; `mobile-nav.tsx:27`) | título da tela, voltar opcional, ação primária à direita; no celular aparece no lugar da marca |
| **`EmptyState`** | textos ad hoc em 15 telas (`18` §1.4) | ícone, título, frase, 2–3 ações |
| **`LoadingSkeleton`** | `animate-pulse` ad hoc; "Carregando…" (`dados/page.tsx:91`, `condicoes`) | variantes `card`, `list`, `stats`, `chart`; usado em `loading.tsx` de cada rota |
| **`ErrorState`** | `.catch(() => {})` + `return null` (`athlete-central.tsx:46,75`; `daily-briefing-panel.tsx:42,63`; `safety-status-card.tsx:16,18`) | mensagem simples, "Tentar de novo", detalhe técnico recolhido só em dev |
| **`BottomSheet`** | 6 sheets manuais (`18` §1.5) | Radix Dialog em modo sheet; arrastar para fechar, Esc, voltar do Android, focus trap, `inert` no fundo, safe area |
| **`ConfirmDialog`** | 11 `window.confirm` | título, consequência, botão destrutivo rotulado, variante com digitação/checkbox |
| **`UndoToast`** | só `cardio/page.tsx:160` | toast com ação "Desfazer" por 6 s; usado em toda exclusão reversível |
| **`DataSourceIndicator`** | proveniência só no `stats-card.tsx:44` | "fonte · data · confiança" em 12 px, ícone por fonte (manual, bioimpedância, relógio, Strava, foto, IA) |
| **`ActionCard`** única | `nba.primary`, `aos.nextBestAction`, limitador, briefing `todayAction`, Decisão nutricional (`10` §2) | prioridade (texto + ícone), frase de ação, botão, "por quê" recolhido; **uma por tela** |
| **`QuickActionsSheet`** | não existe | folha do botão global "+": Registrar peso, Registrar refeição, Registrar atividade, Agendar, Bioimpedância, Exame, Desconforto, Perguntar ao Coach |
| **`Toast`** padrão | `sonner top-right` (`app/layout.tsx:80`) | `bottom-center` acima da barra no celular, `top-right` no desktop; sempre com o valor gravado |
| **`InfoTip`** | `ui/tooltip.tsx` sem uso | ícone "?" que abre a definição do glossário (§5) em popover/sheet |
| **`PendingBadge`** | nada (itens offline invisíveis, `15` §2.7) | selo "no aparelho · enviando" por item em listas |

**Hierarquia visual (DS-07):** por tela, uma métrica Display, um `ActionCard`, um CTA primário Volt. Botões secundários em contorno; terciários como link. Nunca dois CTAs Volt na mesma dobra (hoje: "Iniciar treino" duplicado, `dashboard/page.tsx:203` + `workout-today-card.tsx:147`).

---

## 4. Layout, mobile-first e desktop

| Faixa | Layout | Observação |
|---|---|---|
| < 768 px | Barra inferior 56 px (Início · Treinos · Calendário · Nutrição · Mais) + botão "+" global; `PageHeader` no topo; conteúdo em coluna única | Toast `bottom-center` acima da barra; `pb-safe` |
| 768–1023 px | Trilho de 76 px só ícones com `title` e `sr-only` | Corrigir `ActiveSessionBar` que usa `left-[calc(15rem…)]` nessa faixa (`active-session-bar.tsx:56`) |
| ≥ 1024 px | Sidebar 240 px agrupada por contexto (`08`), conteúdo em 1 ou 2 colunas | Busca global opcional no topo |

**Modo imersivo** (execução de treino e corrida): sem header nem barra; só `ActiveSessionBar` ao sair.

---

## 5. Glossário: jargão → linguagem natural

Regra: o termo técnico pode aparecer **depois** da forma simples, entre parênteses ou em `InfoTip`, nunca sozinho. Os motores continuam usando os nomes internos.

| Termo hoje | Onde aparece | Forma proposta |
|---|---|---|
| RIR, "RIR = Repetições em Recâmara" (definição errada), "RIR ≥ N", "RIR 2" fixo | `executar/page.tsx:945, 950-962, 1188, 1273, 1287`; `athlete-central.tsx:143` | "Quantas repetições ainda conseguiria?" · "Deixe 2 sobrando" · chip "sobram 2". Corrigir a definição (reps em reserva) |
| Deload, "Deload estratégico", "Iniciar semana de deload" | `load-intelligence.ts:105`; `coach-action-preview.ts:130`; `ui/action-card.tsx:101-108` | "Semana de recuperação (deload)" |
| TDEE, "TDEE estimado", "×1.55" | `nutricao/page.tsx:458-459`; `autopilot-card.tsx:151` | "Gasto calórico diário estimado" |
| TMB, "TMB medida pela bioimpedância" | `nutricao/page.tsx:421, 458` | "Gasto em repouso" |
| ACWR, "ACWR interno", "ACWR alto" | `calendario/page.tsx:504`; `cardio/page.tsx:1220`; `next-best-action-engine.ts:46` | "Carga desta semana comparada ao seu normal" · "Carga subiu rápido demais" |
| au, "au (low/medium/high)" | `calendario/page.tsx:504, 573` | "pontos de esforço" · confiança em PT (baixa/média/alta) |
| Top Set, Working, Back-off, Feeder, Corretiva | `executar/page.tsx:42-47, 1223, 1462`; `[id]/page.tsx:519`; `auto-progression-banner.tsx:120` | "Série mais pesada", "Séries principais", "Séries mais leves depois da pesada", "Série de aproximação", "Série de correção"; sigla no `InfoTip` |
| "Working −N%", "Carga N%" | `executar/page.tsx:891, 902`; `athlete-central.tsx:142, 145` | "Hoje: séries principais 10 % mais leves" |
| AOS, "Próxima melhor ação (AOS)", "% confiança" | `athlete-central.tsx:152-153` | Some; vira o único `ActionCard` "Sua próxima ação" |
| NBA, "CRÍTICO/IMPORTANTE/RECOMENDADO/OPCIONAL · sua melhor ação agora" | `athlete-central.tsx:92, 97` | "Faça agora" · "Importante hoje" · "Quando puder" · "Opcional", com ícone |
| EDN 360 "/100" | `athlete-central.tsx:88` | "Seu estado geral" com rótulo (bom / atenção / crítico) e número em segundo plano |
| "Prontidão N/100" | `three-layer-panel.tsx:53`; `executar/page.tsx:900` | "Pronto para treinar: alto / médio / baixo" |
| "Qualidade dos dados N%", "resolver: …" | `athlete-central.tsx:108-109` | "Alguns dados estão velhos" + link |
| MRV ("acima do MRV") | `muscle-volume-intelligence.ts:189` | "acima do volume que você recupera" |
| Nutrition Score, "Score · Evolução" | `nutricao/page.tsx:525, 591` | "Qualidade da alimentação" |
| Calibração metabólica, "Calcular TDEE real" | `metabolic-calibration-card.tsx:35, 38` | "Ajustar gasto pelos seus resultados" |
| Lean Bulk, BF, "BF Atual", "% BF" | `evolucao/page.tsx:988, 1048` | "Ganho de massa com pouca gordura", "Gordura corporal" |
| Digital Twin, "E se…" | `evolucao/page.tsx` | "Simulador: e se…" |
| Camada 1/2/3, "Dados → Interpretação → Prescrição", "Inteligência EDN" | `three-layer-panel.tsx:22, 50, 88` | Some do Início; vira "Como chegamos a isso" recolhido no `ActionCard` |
| Mesociclo, "Split:", "Fase: {enum cru}" | `generation-explanation-card.tsx:40`; `perfil/page.tsx:441, 451` | "Bloco de treino", "Divisão", fase sempre com rótulo em PT |
| "Platô", "refeed/déficit", "Superavit/Deficit" | briefing; `nutricao/page.tsx:798-799` | "Peso parado", "dia com mais carboidrato", "comer menos/mais que gasta" |
| "FREQ=WEEKLY;BYDAY=TU" | `coach-action-preview.ts:134` | "toda terça" |
| "Importado do Manual via manual" | `activity-fingerprint.ts:60-61` | "Registro manual" |
| ids em inglês: `chest`, `strength`, `combat`, `mandatory`, `flexible`, `EXERCISE_TYPE_xx`, `low/medium/high` | `historico/page.tsx:269`; `calendario/page.tsx:504, 573-574`; `cardio/page.tsx:1321`; `evolucao/page.tsx:889-903` | Sempre passar pelo mapa de rótulos (`MUSCLE_PT` com acentos; `STATUS_LABEL`; família e prioridade em PT) |
| "Prescricao", "Previsao", "Plato", "Proteina", "Eliptico", "Natacao", "Erro ao salvar sessao", "Biceps", "Gluteos" | `nutricao/page.tsx:769-1125`; `cardio/page.tsx:129`; `executar/page.tsx:108-111, 804` | Acentuar |
| "Séries efetivas", "RIR médio" (resumo) | `executar/page.tsx:1014-1016` | "Séries que contaram", "Sobra média" |
| "Sugestão EDN: 60kg × 8 (Top Set) · confiança 72%" | `executar/page.tsx:1223-1225` | "Sugerido: 60 kg × 8 · baseado nas últimas 3 sessões" |
| "Rest-pause", "Drop set" | `executar/page.tsx:611` | Manter com `InfoTip` (termos de uso corrente na musculação) |

---

## 6. Microcopy

### 6.1 Padrões

| Situação | Padrão | Exemplo |
|---|---|---|
| Sucesso | verbo no particípio + valor + Desfazer quando reversível | "Peso registrado: 85,0 kg · hoje · Desfazer" |
| Erro de rede | causa + o que foi feito + ação | "Sem conexão. Salvei no aparelho e envio quando voltar. Ver pendentes" |
| Erro do servidor | o que não deu + ação; nunca o motivo técnico | "Não consegui gerar o plano agora. Tentar de novo" |
| Confirmação destrutiva | pergunta + consequência em 1 frase + botão com o verbo | "Excluir plano 'Hipertrofia A'? As sessões feitas ficam no histórico. [Excluir plano]" |
| Estado vazio | título curto + frase + 2–3 ações | ver `18` §2.3 |
| Carregando | skeleton; se demorar > 3 s, frase | "Buscando seus treinos…" |
| Proveniência | fonte · data relativa | "Relógio · há 2 h", "Bioimpedância · 12/10" |

### 6.2 Mensagens de infraestrutura que hoje chegam à tela (todas migram para o padrão acima)

| String | Origem |
|---|---|
| "Configure `ANTHROPIC_API_KEY` no Vercel." / "Sem créditos Anthropic." | `api/ai-coach/route.ts:284-286` |
| "API key not configured" / `e.message` | `analyze-meal/route.ts:39, 71` → `meal-logger.tsx:211`; `analyze-document/route.ts:20, 28` |
| "aplique PROPOSAL_multisport_phase5_strava.sql" | `api/strava/sync/route.ts:38` → `cardio/page.tsx:239` |
| "aplique PROPOSAL_multisport_phase3.sql" / "migração da Fase 3/5" | `planned-activities/route.ts:14`; `activity-sheets.tsx:204, 278`; `calendario/page.tsx:354, 562`; `cardio/page.tsx:228` |
| "Disponível depois que a migração 03 … for aplicada" | `my-recipes.tsx:87` |
| "Exclusão indisponível: service role não configurado no servidor." | `delete-account/route.ts:90` |
| `{"error":"Unauthorized"}` (JSON cru ao abrir `/api/strava/connect`) | `strava/connect/route.ts:11-12` |
| "User denied Geolocation" e outros `err.message` do navegador/plugin | `native/location/index.ts:68, 130` |
| `error.message` do Postgres | `physical-conditions/route.ts:44, 96`; `planned-activities/route.ts:58, 62, 161`; `offline-queue.ts:133` |
| `authError.message` do Supabase ("Email not confirmed", rate limit em inglês) | `login/page.tsx:47, 77`; `actions/auth.ts:39` |
| "RRULE inválida: …" | `planned-activities/route.ts:56` |
| "Falha no Health Connect: HEALTH_…" | `import-runs.ts:224` |
| "Failed to fetch" | `update-manager.tsx:72, 87, 113` |
| "AI did not return valid JSON" (log; UI amigável) | `generate-challenges/route.ts:104` |

Regra: a API devolve `code` + mensagem técnica; o cliente mapeia `code` para texto do usuário e guarda o técnico no console.

---

## 7. Performance percebida e offline

| Regra | Hoje | Proposta |
|---|---|---|
| Skeleton em vez de spinner | `animate-pulse` ad hoc; Nutrição e Perfil sem loading; Dados com texto | `LoadingSkeleton` + `loading.tsx` em todas as rotas de `src/app/app/*` |
| Erro por rota | nenhum `error.tsx` | `error.tsx` com `ErrorState` em todas as rotas |
| Fetch | 0 usos de `useQuery` apesar do provider; `useEffect` + `getJSON` TTL 30 s; dashboard com 3 rodadas sequenciais (`dashboard/page.tsx:55, 112, 165`) e bioimpedância buscada 2× | Consolidar consultas do dashboard em 1 rodada; adotar React Query nas telas client (cache, retry, stale) sem mudar APIs |
| Gráficos | Recharts estático em 6 arquivos, inclusive radar recolhido no ranking | `next/dynamic` para gráficos abaixo da dobra |
| Imagens | 0 `next/image` | `next/image` em avatares, capas de exercício |
| Links | `<a href>` interno em `athlete-central.tsx:103, 130, 169`; `apk-update-banner.tsx:65` | `<Link>` |
| Offline | pílula global; itens pendentes invisíveis nas listas; "Carregando…" eterno sem sessão | banner `Sem conexão` por tela de leitura; `PendingBadge` por item; `ErrorState` offline |
| Fila | chave global `edn_offline_queue_v1` | chave por usuário (`18` O-D5) |

---

## 8. Propostas numeradas

| # | Problema | Evidência | Causa | Solução | Benefício | Impacto | Esforço | Risco | Preservado | Mockup | Critério de aprovação |
|---|---|---|---|---|---|---|---|---|---|---|---|
| DS-01 | Avisos na cor do CTA | T1 | remap `orange`/`lime` | Remover remap; semântica por token | Estado legível | Alto | M | Médio (muitas classes) | paleta Volt | 21/22 todos | Nenhum uso de `orange-*`/`lime-*` fora de `edn.*` |
| DS-02 | Bordas sem token | T6 | APEX não implementado | `--edn-line`, `--edn-line-strong`, `--edn-surface-*` | Consistência | Médio | P | Baixo | — | 21 §DS | Tokens presentes e usados |
| DS-03 | Laranja residual | T4 | migração incompleta | Apagar `glow-blue*`, `gradient-card` laranja, `pulseRing` | Identidade única | Baixo | P | Nenhum | — | 22 §Início | 0 ocorrências de `212,133,58` |
| DS-04 | Hex fora dos tokens | T5 | atalho | Tokens | Contraste controlado | Baixo | P | Nenhum | — | — | 0 hex em classes de texto |
| DS-05 | Texto 10 px | T2 | hábito | `text-xs` mínimo | Leitura (`20`) | Alto | M | Baixo (layout) | — | todos | 0 `text-[10px]` |
| DS-06 | Alvos < 44 px | T3; `20` §3 | Button 40 px | Button 44/52; alvos revisados | Toque em movimento | Alto | M | Baixo | — | todos | Lighthouse "tap targets" 100 |
| DS-07 | Vários CTAs e várias "próximas ações" | `10` §2 | sem hierarquia | `ActionCard` único, 1 CTA por dobra | Clareza ("não tô sabendo") | Alto | M | Baixo | motores (NBA, AOS, briefing continuam calculando) | 21/22 §Início | 1 `ActionCard` por tela |
| DS-08 | Sem título por tela | `header.tsx:33` | prop nunca passada | `PageHeader` | Orientação | Alto | P | Nenhum | — | 22 todos | Título visível em todas as telas |
| DS-09 | Jargão sem explicação | §5 | tooltip sem uso | Glossário + `InfoTip` | Compreensão | Alto | M | Baixo | nomes internos | 21/22 §Treino, §Início | Nenhuma string da coluna "hoje" visível sem forma simples |
| DS-10 | Infra na tela | §6.2 | erro repassado | `code` → texto do usuário | Confiança | Alto | M | Baixo | logs técnicos | — | 0 strings de §6.2 na UI |
| DS-11 | Sem skeleton/erro por rota | §7 | ausência | `loading.tsx`/`error.tsx` + componentes | Percepção de velocidade ("não é dinâmico") | Alto | M | Baixo | APIs | 21/22 §ESTADOS | Toda rota com ambos |
| DS-12 | Componentes compartilhados ausentes | §3 | — | 13 componentes canônicos | Consistência, menos código | Alto | G | Médio | comportamento atual | 21/22 §PADRÕES | 6 sheets e 11 confirms migrados |
| DS-13 | Código morto visual | T7; `athlete-intelligence-panel.tsx`; `wearable-metrics-card.tsx`; `canonical-body-card.tsx` (reutilizar) | — | Remover; reutilizar `CanonicalBodyCard` | Base limpa | Baixo | P | Baixo | — | — | 0 componentes sem importação |

## 9. Classificação

**Só visual:** DS-02, DS-03, DS-04, DS-05, DS-13.
**Interação:** DS-01 (semântica), DS-06, DS-07, DS-08, DS-09, DS-11, DS-12.
**Defeitos:** DS-10 (mensagens de infraestrutura), `ActiveSessionBar` no trilho `md`, `<a href>` interno.
**Mudança funcional (exige aprovação):** nenhuma. Os motores que produzem NBA, AOS, briefing, prontidão e scores continuam iguais; só a superfície muda.

## 10. O que NÃO muda

Paleta Volt e Midnight; Inter; tokens semânticos existentes; Radix como base; sonner; estrutura `ui/`; textos legais; nomes internos de métricas e ações nos motores e APIs.
