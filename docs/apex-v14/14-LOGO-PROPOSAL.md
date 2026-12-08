# 14 — Proposta de nova logo do Coach EDN

Navegável em `prototype/index.html#/LOGO` (abas Proposta, Aplicações, Antes e depois, Construção). Arquivos prontos em `logo/`.

## Problema atual
| Onde | Hoje | Problema |
|---|---|---|
| Ícone instalado (PWA/Android, `public/icons/*`, `manifest.json`) | raio branco em círculo azul | símbolo genérico, sem ligação com treino nem com EDN; cor (azul) fora da identidade |
| Logo dentro do app (barra lateral, cabeçalho) | letra “E” itálica num quadrado sólido laranja | é outra marca em relação ao ícone; o quadrado chapado some entre outros ícones e perde forma em 16 px |

Resultado: o atleta vê **duas marcas diferentes** — uma no celular, outra dentro do app.

## Proposta
**Conceito A · Progressão (recomendado).** Um “E” inclinado 10°, no mesmo itálico do “EDN”, com as três barras **crescendo de baixo para cima (27 → 33 → 38)** — a sobrecarga progressiva da metodologia — e o topo cortado em diagonal para a frente. Continua lendo como “E” em 16 px.

Alternativas avaliadas:
- **B · Anilhas** — espinha + barras soltas como anilhas empilhadas. Mais diferente, mas os vãos somem em 16 px.
- **C · Pico** — barra do meio vira linha de evolução. A linha fina some no favicon e no ícone de notificação.

## Sistema
| Peça | Especificação | Arquivo |
|---|---|---|
| Símbolo | grade 64×64; barras 9; espaços 6,5; cantos 2; inclinação 10° | `coach-edn-simbolo-laranja.svg` (+ `-volt`, `-branco`, `-escuro`) |
| Logotipo | símbolo + “Coach” (peso 600, Ice) + “EDN” (peso 900, itálico, cor da marca) | `coach-edn-logotipo.svg` |
| Ícone do app | fundo Midnight (#101923→#0E151D) com borda sutil; símbolo na cor da marca a 70% | `coach-edn-icone-app.svg`, PNG 512/192/180 |
| Android adaptativo | frente: símbolo na área segura (66 de 108 dp); fundo: #101923 | `android-adaptive-foreground.svg`, `android-adaptive-background.svg` |
| Ícone de notificação Android | símbolo branco, sem fundo | `android-notificacao-branco.svg` |
| Favicon | símbolo sem fundo, 16 e 32 px | `png/coach-edn-simbolo-laranja-16.png`, `-32.png` |
| Área de proteção | 4,5 unidades em volta do símbolo | — |
| Tamanho mínimo | 16 px (símbolo) · 24 px com o nome ao lado | — |
| Não fazer | contorno, sombra forte, girar, esticar, mudar a ordem das barras, aplicar sobre fundo de baixo contraste | — |

Funciona com a marca **Laranja EDN** (recomendada) e com **Volt** — os dois arquivos estão prontos.

## Impacto técnico (após aprovação)
- Web/PWA: trocar `public/icons/*` (favicon 16/32, apple-touch 180, 192, 512 e maskable) e `manifest.json`; logo nos componentes `sidebar.tsx`, `mobile-drawer.tsx`, `mobile-nav.tsx`, login/cadastro e landing.
- Android: ícone adaptativo e splash são gerados no CI (`.github/workflows/android-build.yml`) — trocar os recursos ali. **Muda o ícone no celular dos atletas: precisa da sua aprovação** (mesma regra de alteração de APK).
- Esforço: P (meio dia) para web; P para o CI do Android.

## Pendências antes de adotar
- Busca de anterioridade de marca (INPI) não foi feita.
- Validar em aparelho: ícone adaptativo em launchers diferentes (círculo, squircle) e ícone de notificação.

## Decisão (01/12/2026)
Adotado o **conceito B · Anilhas, na cor Volt (#C8FA75)**, sobre fundo Midnight. Implementado no app (commit `07b4c0e`):
- componente `src/components/brand/logo.tsx` em todos os pontos onde havia o “E” laranja ou o raio;
- ícones PWA/navegador com nomes novos (`public/icons/coach-edn-*`), `apple-touch-icon.png`, `manifest.json`, `layout.tsx`, cache do service worker v4;
- APK: `native/android/res/` (launcher legado, redondo, adaptativo, splash) copiado pelo CI (`android-build.yml`); build disparado no commit `a5ad430`.
- Favicon usa o símbolo sobre bloco escuro: Volt sozinho tem contraste de 1,1:1 em aba clara.
- As cores da interface continuam laranja; o tema Volt completo é uma etapa separada.
