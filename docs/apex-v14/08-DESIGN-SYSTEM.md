# 08 — Design system APEX V14

Fonte navegável: `prototype/index.html#/DS` (abas Tokens, Componentes, Estados). Implementação prevista sobre os tokens que o app já tem (`src/app/globals.css` → variáveis `--edn-*` em canais RGB + Tailwind `edn-*`), trocando valores, não nomes.

## Tokens

| Token | Valor | Uso | Contraste |
|---|---|---|---|
| `--bg` | #0E151D | fundo da página | — |
| `--bg-2` (Midnight) | #101923 | barra lateral, campos | — |
| `--surface` | #16212C | card plano | — |
| `--surface-2` (Slate) | #1D2B38 | card | — |
| `--surface-3` | #25374A | chips, trilhos de barra | — |
| `--line` | #2A3B4C | divisória decorativa | não usar em controles |
| `--line-strong` | **#6B7F90** | borda de campos e controles | 3,48 sobre Slate · 4,27 sobre Midnight |
| `--text` (Ice) | #F2F6F9 | texto | 16,3 / 13,3 |
| `--text-2` | #A9BAC8 | secundário | 8,9 / 7,3 |
| `--text-3` | #8496A6 | legenda | ≥ 4,5 sobre Slate |
| `--brand` (Ember) | #FF7A18 | CTA, seleção, foco | 6,79 sobre Midnight |
| `--on-brand` | #0E151D | texto no CTA | 6,79 |
| `--success` | #36C98F (tema Volt: #63D9C5) | feito, evolução | ≥ 8 |
| `--warning` | **#F5D04C** | atenção (sempre com ícone) | 11,8 |
| `--danger` | **#FF6B8A** | erro, destrutivo | 6,5 |
| `--cardio` | #79B8FF | endurance | 8,5 |
| `--recovery` | #B6A2FF | sono, HRV | 8,1 |
| `--nutrition` | #63D9C5 (tema Volt: #5FD38E) | alimentação | 10,3 |

Tema alternativo `data-theme="volt"`: `--brand #C8FA75`, `--on-brand #101923` (14,67:1).

## Regras
1. **Estado nunca só por cor** — chip/alerta sempre com ícone e texto.
2. Bordas de **controles** usam `--line-strong` (WCAG 1.4.11).
3. Números tabulares, vírgula decimal, unidade separada; ausência = "—" ou "sem dados", **nunca 0**.
4. Alvos ≥ 44 px; ações de treino 52–56 px; Android fecha folhas com o voltar.
5. Movimento respeita `prefers-reduced-motion`; foco visível de 2 px na cor da marca.
6. Proveniência: toda métrica do Data Hub mostra fonte · quando · confiança.
7. Simulação e proposta têm rótulo próprio (`tag-sim`, `tag-new`) — usado só no protótipo/onboarding.

## Escala
Tipo: 30/25 (H1 desktop/celular, itálico 800) · 16 (seção) · 15 (corpo) · 13 (secundário) · 12 (legenda, mínimo). Espaço 4·8·12·16·24·32. Raios 8·12·16·22. Pontos de quebra: ≤ 760 (uma coluna, barra inferior) · 761–1100 (trilho de ícones) · > 1100 (barra lateral completa) · ≥ 1600 (conteúdo 1520 px).

## Componentes canônicos (protótipo → app)
| Protótipo | No app (existente → evolução) |
|---|---|
| `metric()` + `prov()` | `StatsCard` + indicador de fonte/confiança (novo `DataSourceIndicator`) |
| `.card.hero` "Próxima melhor ação" | `AthleteCentral` NBA |
| `.stepper` + `.rir` | linha de série em `executar/page.tsx` (cartão "Próxima série" do V10) |
| `.timer-ring` | `RestTimer` |
| `.action-card` + `.diff` | **novo** `ActionPreview` (portão do Coach, Autopilot, deload) |
| `.callout` ok/warn/bad/info | `SafetyAlert`, `ErrorState`, `OfflineIndicator` |
| `emptyState`, `skel` | `EmptyState`, `LoadingSkeleton` |
| `.media` + controles | **novo** `ExerciseMediaPlayer` (spec em `07`) |
| `sheet()` | `BottomSheet`/`ConfirmationDialog` (Radix Dialog) com voltar do Android |
| `.input.uncertain` + `.hint.warn` | campo de revisão de extração (bioimpedância, laudo, ficha, foto) |
| `.offline-pill` | `OfflineQueueFlusher` (aviso já existe desde o V10) |
