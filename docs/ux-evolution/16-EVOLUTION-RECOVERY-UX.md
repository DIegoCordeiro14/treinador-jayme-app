# 16 — Evolução, recuperação e Central de Dados

## 1. Resumo

A Evolução tem quatro motores de projeção na mesma tela (evolution-intelligence, progress-intelligence, Digital Twin, ProjectionCompare), oito abas e um cabeçalho de peso que dá precedência à bioimpedância sem olhar a data. Ela responde "estou evoluindo?" e "o que precisa de atenção?", responde pela metade "quanto?" e não responde "os dados estão atualizados?". A recuperação não tem tela própria: aparece como pilar do EDN 360, card de sono e linha de relatório. A Central de Dados mostra fonte, idade e confiança, mas quando o peso dispara "quebra de tendência" ela rotula como "fora da faixa esperada", crítico, sem botão para confirmar, e congela a meta. A proposta reorganiza a Evolução em quatro perguntas, deixa um só motor de projeção visível (os outros ficam no nível 3), cria a seção "Recuperação" em linguagem simples e dá à Central as ações que faltam. Nenhum motor é alterado; muda o que é mostrado e quando.

## 2. O que existe hoje

| Área | Item | Evidência | Situação |
|---|---|---|---|
| Evolução | 4 cards do topo (Peso, etc.) | `src/app/app/evolucao/page.tsx:610` | Peso = `newestBio` antes de qualquer medida, sem ler `body_weight_logs` |
| Evolução | "Seu momento atual" (0–100, limitador, matriz Performance × Composição, antes/depois, projeção 90 d) | `components/evolucao/evolution-intelligence-panel.tsx:64-189` | Motor 1 |
| Evolução | "Estado atual do atleta" (30/60/90 d) | `/api/progress-intelligence`, `route.ts:37-51` | Motor 2 |
| Evolução | "E se…" (Digital Twin) | `/api/twin-scenarios`, `route.ts:15, 30-32` | Motor 3; peso = última bio; `leanKg` é massa muscular esquelética |
| Evolução | ProjectionCompare + ApplyDeloadCard | `components/evolucao/projection-compare.tsx`; `ui/action-card.tsx:101-108` | Motor 4; "Deload" sem explicação |
| Evolução | 8 abas (Peso, Medidas, Bioimpedância, Performance, Volume, Projeções, Correlações, …) | `evolucao/page.tsx:681-690` | Aba padrão Bioimpedância (`:301`) |
| Evolução | Linha do tempo, relatório semanal IA | `evolucao/page.tsx:564-576` | `catch` devolve zeros (`generate-weekly-report/route.ts:220-226`) |
| Evolução | Correlações com aviso "não provam causa e efeito" | `evolution-intelligence-tab.tsx:136-145` | Bom |
| Evolução | Projeções: taxa `trend7d*2` rotulada kg/semana | `evolucao/page.tsx:165, 190, 260-261` | **Defeito** (dobra) |
| Recuperação | Pilar no EDN 360 (`computeRecoveryState`) | `athlete-central.tsx:79`; `athlete-360/route.ts:151-171` | Número sem explicação |
| Recuperação | Card "Sono" no Início | `dashboard/page.tsx:234` | Só valor |
| Recuperação | Bloco na Central de Dados (sono, HRV, FC repouso, estresse) | `metric-catalog.ts:76-80` | Lista |
| Recuperação | `recovery_logs` | `evolution-intelligence/route.ts:47` | **Ninguém escreve**; recuperação cai no substituto do perfil |
| Recuperação | Prontidão N/100 no aquecimento do treino | `executar/page.tsx:881-934` | Jargão ("Working −N%") |
| Central | Anel de qualidade, confiança global, métricas por domínio, conflitos com "Usar X" | `dados/page.tsx:45-58, 119-133, 147-158` | Funciona |
| Central | Quebra de tendência → "Peso com valor fora da faixa esperada", crítico | `data-quality-engine.ts:57`; `trend-break.ts:32, 53` | **Sem ação de confirmar**; meta congelada (`nutrition-target-stability.ts:141-146`) |
| Central | Confirmar conflito grava em `athlete_measurements` | `measurements/confirm/route.ts:37` | Início, Evolução, Nutrição e Perfil **não leem** essa tabela |
| Central | Método, sincronização, histórico, adicionar/editar | — | **Não existem** |
| Central | Circunferências e altura | `athlete-metrics-collector.ts:98-101` | Fora do hub |
| Componentes | `CanonicalBodyCard` (valor + fonte + confiança) | `canonical-body-card.tsx:27` | Pronto, **não usado** |

## 3. Jornadas: atual × proposta

| Jornada | Hoje | Proposta | Redução |
|---|---|---|---|
| "Estou evoluindo?" | Evolução → rolar até "Seu momento atual" → interpretar 0–100 e matriz = **1 toque + leitura de 3 blocos** | Evolução → primeira frase: "Sim: +4 kg no supino e −1,2 kg em 4 semanas" = **1 toque** | leitura 3× menor |
| "Quanto?" | Antes vs Depois (parcial), em bloco intermediário | Bloco "Nas últimas 4 semanas" com 3 números e seta | — |
| "O que precisa de atenção?" | Limitador dentro de "Seu momento atual" | Bloco "Atenção" com 1 item e botão de ação | — |
| "Os dados estão atualizados?" | **Sem resposta** (só "Confiança corpo %") | Linha "Peso de hoje · bioimpedância há 58 dias · relógio ontem" | novo |
| Ver meu peso correto após registrar | Cabeçalho mostra bio antiga (ver `11`) | Cabeçalho = mais recente, com fonte e data | corrige |
| Confirmar que uma variação de peso está certa | **Impossível** (Central mostra "fora da faixa", sem botão) | Central ou folha de peso → "Está correto" = **1 toque** | novo |
| Entender a recuperação | EDN 360 pilar + card Sono + Central = **3 lugares** | Seção "Recuperação" na Evolução: estado, por quê, o que fazer = **1 toque** | −66 % lugares |
| Registrar bioimpedância | Evolução → aba Bio → Registrar → importar → revisar → salvar = **5** | Mesmo fluxo (bom), via Evolução › Registrar › Bioimpedância | — |

## 4. Wireframes

### 4.1 Evolução (mobile)

```
┌──────────────────────────────────┐
│ Evolução              [Registrar ▾]│  ← Peso · Medidas · Bioimpedância
├──────────────────────────────────┤
│ ESTÁ EVOLUINDO ✓                  │
│ Força subindo, peso em queda      │
│ controlada nas últimas 4 semanas. │
├──────────────────────────────────┤
│ NAS ÚLTIMAS 4 SEMANAS             │
│ Peso   85,0 kg   ▼ 1,2 kg         │
│ Supino 72 kg     ▲ 4 kg           │
│ Treinos 14 de 16 planejados       │
├──────────────────────────────────┤
│ ATENÇÃO                           │
│ Proteína abaixo da meta em 5 dos  │
│ 7 dias. [Ver na Nutrição]         │
├──────────────────────────────────┤
│ SEUS DADOS                        │
│ Peso: hoje (registro manual)      │
│ Composição: bioimpedância há 58 d │
│   ⚠ desatualizada [Registrar]     │
│ Relógio: sincronizado ontem       │
├──────────────────────────────────┤
│ RECUPERAÇÃO            boa 78/100 │
│ Sono 7 h 20 · FC repouso 54       │
│ Hoje dá para treinar forte. ▸     │
├──────────────────────────────────┤
│ Peso e medidas                  ▸ │
│ Força por exercício             ▸ │
│ Projeção (90 dias)              ▸ │  ← um motor
│ Explorar cenários ("E se…")     ▸ │  ← nível 3
│ Correlações e relatório semanal ▸ │
└──────────────────────────────────┘
```

Estados: **vazio** (sem registros) "Registre peso ou faça um treino para começar a ver evolução" com dois botões; **carregando** skeleton dos 4 blocos; **erro** ErrorState por bloco (os outros seguem); **offline** mostra o último estado conhecido com selo "atualizado há X".

### 4.2 Recuperação (seção expandida)

```
│ RECUPERAÇÃO                        │
│ Estado: boa (78/100)               │
│ Por quê: dormiu 7 h 20 (meta 7 h), │
│  FC de repouso estável, treinou    │
│  pesado há 2 dias.                 │
│ Hoje: pode treinar forte. Se sentir│
│  cansaço, reduza 1 série por       │
│  exercício.                        │
│ [Registrar como me sinto]          │  ← escreve recovery_logs (hoje vazio)
│ Últimos 7 dias  ▁▃▅▆▆▇▇            │
```

### 4.3 Central de Dados (mobile)

```
┌──────────────────────────────────┐
│ ‹ Seus dados                     │
│ Qualidade geral ◕ 82 %           │
│ 2 itens precisam de você         │
├──────────────────────────────────┤
│ ⚠ Peso mudou 4 kg em 3 dias      │
│ 89 kg (bio, 12/10) → 85 kg (hoje)│
│ [Está correto] [Corrigir valor]  │
├──────────────────────────────────┤
│ CORPO                            │
│ Peso 85,0 kg · hoje · manual ✓   │
│ Gordura 18 % · há 58 d · bio ⚠   │
│ Cintura — · sem registro [+]     │
│ RECUPERAÇÃO                      │
│ Sono 7 h 20 · ontem · relógio ✓  │
│ …                                │
└──────────────────────────────────┘
```

Cada linha abre: histórico (gráfico simples), método (manual / bioimpedância marca X / relógio), última sincronização, botão Adicionar. Estados: carregando skeleton; erro por domínio; vazio "Nenhum dado ainda neste grupo".

### 4.4 Desktop

Evolução em duas colunas: esquerda com as quatro perguntas e Recuperação; direita com gráficos (peso, força, projeção). Central de Dados como tabela com filtros por domínio e painel lateral de detalhe.

## 5. Propostas

**E-01 · Evolução organizada em quatro perguntas**
Problema: 4 cards + 3 painéis + 8 abas; usuário não acha a resposta. Evidência: `evolucao/page.tsx:681-690`; `evolution-intelligence-panel.tsx:64-189`. Causa: cada motor ganhou um bloco. Solução: estrutura do wireframe 4.1; motores existentes alimentam os blocos (evolution-intelligence para "está evoluindo" e "atenção"; progress-intelligence para "nas últimas 4 semanas"). Benefício: leitura em 10 s. Impacto: alto. Esforço: M. Risco: baixo. Preservado: todos os cálculos. Mockup: 22-J33. Aprovação: em teste, usuário responde às 4 perguntas sem rolar além da primeira tela.

**E-02 · Um só motor de projeção visível**
Problema: quatro projeções diferentes na mesma tela. Evidência: motores 1–4 em §2. Solução: "Projeção (90 dias)" usa evolution-intelligence; Twin vira "Explorar cenários" no nível 3; ProjectionCompare só dentro de cenários; progress-intelligence alimenta o bloco de 4 semanas sem mostrar sua própria projeção. Esforço: P (só exibição). Preservado: os quatro motores continuam calculando. Aprovação: uma única curva de projeção na primeira tela.

**E-03 · Cabeçalho de peso correto, com fonte e data**
Problema: precedência fixa da bio; `body_weight_logs` ignorado. Evidência: `evolucao/page.tsx:365-371, 538-544, 610`. Solução: usar `canonicalWeight` e o `CanonicalBodyCard` existente. **Defeito** (ver `11` D1, D11). Esforço: P. Aprovação: pesagem manual mais nova aparece no cabeçalho.

**E-04 · "Seus dados" com frescor**
Problema: não há aviso de dado velho. Evidência: só "Confiança corpo %". Solução: bloco com data e fonte de peso, composição e relógio; aviso "desatualizada" a partir de N dias (sugestão 45, regra a aprovar) com botão de registrar. Esforço: P. Aprovação: bio antiga aparece como desatualizada.

**E-05 · Seção "Recuperação" em linguagem simples**
Problema: recuperação espalhada em 3 lugares, número sem explicação. Evidência: `athlete-central.tsx:79`; `dashboard/page.tsx:234`; `metric-catalog.ts:76-80`. Solução: seção 4.2 alimentada por `computeRecoveryState` (mesmas entradas); frases geradas por regras determinísticas a partir dos fatores já calculados. Esforço: M. Preservado: `recovery-engine`, `fatigue-state-engine`. Mockup: 22-J34. Aprovação: usuário explica em teste "por que está 78".

**E-06 · "Registrar como me sinto" alimentando `recovery_logs`**
Problema: tabela sem escrita; recuperação sempre no substituto do perfil. Evidência: `evolution-intelligence/route.ts:47`. Solução: 3 perguntas (sono, dor muscular, energia) em 1 toque cada, gravando `recovery_logs`. **Mudança funcional (exige aprovação)**: passa a existir uma entrada de dados nova e os motores passam a receber dado real. Esforço: M. Aprovação: motor usa o registro em vez do substituto.

**E-07 · Central de Dados com ações**
Problema: quebra de tendência sem confirmar; sem método, histórico, adicionar. Evidência: `data-quality-engine.ts:57`; `dados/page.tsx:111, 119`. Solução: card "precisa de você" com "Está correto" (grava aceite, libera meta) e "Corrigir"; linha de métrica abre histórico e método; botão Adicionar abre a folha de registro correspondente. A persistência do aceite de quebra de tendência é **mudança funcional (exige aprovação)** (`nutrition-target-stability` passa a ler o aceite). Esforço: M. Mockup: 22-J35. Aprovação: após "Está correto", a meta deixa de ficar congelada.

**E-08 · Fontes de leitura unificadas**
Problema: confirmar na Central grava onde as telas não leem; 4 séries de peso. Evidência: `measurements/confirm/route.ts:37`; `body-state/route.ts:22-28`; `dashboard/page.tsx:112-116`. Solução: todas as telas leem via `canonicalWeight`/hub (inclui `athlete_measurements`). **Mudança funcional de leitura (exige aprovação)** por tocar em consultas. Esforço: M. Aprovação: um só número de peso em todas as telas no mesmo instante.

**E-09 · Linguagem natural**
Ver glossário §7. Só visual. Esforço: P.

### Defeitos

| # | Defeito | Evidência | Correção |
|---|---|---|---|
| DE-1 | Cabeçalho ignora pesagens manuais | `evolucao/page.tsx:610, 365-371` | E-03 |
| DE-2 | Taxa ×2 rotulada kg/semana | `evolucao/page.tsx:165, 190, 260-261` | Remover ×2 |
| DE-3 | Twin `leanKg` = massa muscular esquelética | `twin-scenarios/route.ts:32` | Renomear e rotular |
| DE-4 | Delta sob o peso da bio calculado de `body_measurements` | `evolucao/page.tsx:548, 610` | Mesma série |
| DE-5 | Relatório semanal devolve zeros em erro | `generate-weekly-report/route.ts:220-226` | Devolver erro, não zeros |
| DE-6 | Realtime não assina `body_measurements` | `realtime-sync.ts:17-21` | Adicionar |
| DE-7 | `body_measurements.date` em UTC | `evolucao/page.tsx:382` | Data local |
| DE-8 | `/api/athlete-state` cache 30 min nunca invalidado | `athlete-state/route.ts:9` | `invalidate()` em `WEIGHT_UPDATED` |
| DE-9 | `CanonicalBodyCard`, `useLatestMetrics`, event bus sem uso | `canonical-body-card.tsx`; `useLatestMetrics.ts`; `athlete-events.ts:51-61` | Usar (E-03/E-04) ou remover |

## 6. Classificação

- **Só visual:** E-02 (exibição), E-09, rótulos de DE-3.
- **Interação:** E-01, E-04, E-05, E-07 (UI), aba padrão da Evolução deixa de ser Bioimpedância.
- **Defeitos:** DE-1 a DE-9.
- **Mudança funcional (exige aprovação):** E-06 (escrita em `recovery_logs`), E-07 (persistir aceite de quebra de tendência), E-08 (leitura unificada), regra de validade da bio (E-04, coordenar com `11` §6.3).

## 7. Glossário de termos trocados

| Hoje | Proposto |
|---|---|
| Lean Bulk | ganho de massa com pouca gordura |
| BF / % BF | gordura corporal |
| Matriz Performance × Composição | força × composição corporal |
| Digital Twin / E se… | explorar cenários |
| Score EDN / Confiança corpo | nota geral / confiança dos dados do corpo |
| Prontidão N/100 | recuperação N/100 (boa · média · baixa) |
| Working −N% / Carga −N% / RIR ≥ N | hoje: menos N % de séries / menos N % de carga / pare com N repetições sobrando |
| Deload / Aplicar deload | semana de recuperação / começar semana de recuperação |
| Platô | resultado parado |
| Peso com valor fora da faixa esperada | peso mudou mais que o esperado: está correto? |
| Qualidade dos dados N% | seus dados: N % completos e atuais |
| Evolução positiva / Requer atenção | está evoluindo / precisa de atenção |
| Top Set atual | sua carga mais pesada |
| kg/sem | kg por semana |

## 8. O que NÃO muda

`computeRecoveryState`, `fatigue-state-engine`, `recovery-evolution-engine`, evolution-intelligence, progress-intelligence, twin-scenarios, ProjectionCompare, Theil–Sen e `trend-break`, `nutrition-target-stability` (só passa a ler um aceite se E-07 for aprovado), `data-quality-engine`, `metric-catalog`, `canonicalWeight`, tabelas existentes, RLS, correlações e seu aviso de causalidade.
