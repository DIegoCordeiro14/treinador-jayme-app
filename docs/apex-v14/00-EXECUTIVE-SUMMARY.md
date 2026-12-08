# 00 — Resumo executivo · Coach EDN APEX Performance V14

**Referência:** repositório `DIegoCordeiro14/treinador-jayme-app`, branch `main`, commit `524ccd3`, 01/12/2026. Auditoria somente leitura; nenhuma alteração no app, banco, deploy, APK ou OTA nesta etapa.

## Veredito sobre o APEX V13
Boa atmosfera visual, mas **não serve como base de implementação**:
- **0 de 167** funcionalidades reais completamente contempladas (109 parciais, 44 ausentes, 10 inadequadas, 3 não verificadas, 1 não aplicável).
- 81 das 112 jornadas usam o mesmo molde genérico; nenhuma mostra vazio, carregando, erro, offline, conflito ou permissão negada.
- 15 jornadas inventam funcionalidades (raio-X, central de exames, versões do plano…) sem dizer que não existem.
- Troca a navegação real e a identidade laranja da marca sem justificativa.

## Indicadores da auditoria

| Indicador | Valor | Fonte |
|---|---|---|
| Rotas de página vivas | 25 (1 pública, 3 de acesso, 21 autenticadas) + 17 legadas compiladas | `01` |
| Rotas de API | 46 (41 chamadas pela UI, 1 pelo cron, 4 sem chamador) | `01` |
| Componentes `.tsx` | 68 (54 em uso) | `01` |
| Funcionalidades reais identificadas | **167** (+24 inventadas pelo V13) | `02` |
| V13 · completas / parciais / ausentes / inadequadas / não verificadas | 0 / 109 / 44 / 10 / 3 | `02` |
| Jornadas necessárias (V14) | **51** (+ menu Mais, Design system, Galeria) · 196 estados | protótipo |
| **V14 · funcionalidades completas** | **65 / 166 = 39,2%** | `02b`, `02c` |
| **V14 · completas + parciais** | **166 / 166 = 100%** (0 ausentes) | `02b`, `02c` |
| Melhorias propostas | 24 (2 P0, 7 P1, 11 P2, 4 P3); 10 dependem de backend | `05` |
| Exercícios no catálogo | 134 (0 personalizados; 84 em uso) | `06` |
| Exercícios com mídia aprovada | **0 / 134 = 0%** | `06` |
| Sem mídia (link de busca do YouTube) | 35 | `06` |
| Mídia quebrada/bloqueada | 3 | `06` |
| Suspeita de mídia errada | 6 fortes/moderadas + 5 leves | `06` |
| Licença pendente | 134 / 134 | `06` |
| Animações (GIF/WebP/loop) existentes | 0 | `06` |
| Validação do protótipo | 392 capturas, 0 rolagem lateral (320–1920 px), 0 elementos sem nome, 0 erros JS | `13` |

Cobertura de 100% **não** é declarada: 101 funcionalidades estão só parcialmente desenhadas, e nada foi testado em aparelho Android.

## Achados mais graves no app atual (independentes do redesign)
1. **P0 — O Coach aplica 25 tipos de ação sem confirmação na tela**, inclusive gravar condição física como confirmada.
2. P1 — Bioimpedância importada é gravada com a data de hoje.
3. P1 — Refeição por foto é confirmada sem ver as calorias; o alimento identificado é trocado em silêncio.
4. P1 — Laudos e fotos vão para IA externa sem consentimento na tela (LGPD).
5. P1 — A fila offline descarta registros recusados sem avisar.
6. P1 — Preferências de notificação são salvas, mas nada é entregue.
7. P1 — Na execução do treino, a demonstração abre o YouTube fora do app; 0% de mídia aprovada.

## Proposta V14
- **Nova logo** (`14`): um "E" inclinado com barras que crescem de baixo para cima (progressão de carga), substituindo o "E" no quadrado laranja e o raio azul genérico do ícone instalado — hoje o app tem duas marcas diferentes.
- **Identidade:** superfícies Midnight/Slate e família semântica do APEX + **Laranja EDN** como marca (recomendado). O tema Volt fica disponível no protótipo para comparação.
- **Acessibilidade:** borda de campo 3,48:1 (a do APEX tinha 1,44–2,94); "estado nunca só por cor". Volt e laranja se confundem com "atenção" para daltônicos.
- **Navegação:** mantém a barra inferior real (Início · Treinos · Coach · Evolução · Mais), o modo imersivo e a barra de sessão ativa. Na Web, barra lateral agrupada por domínio.
- **Jornadas:** 51, cada uma com estados reais, e as funcionalidades novas sempre marcadas como proposta.
- **Fluxos críticos redesenhados:**
  - portão de confirmação do Coach;
  - refeição por foto com estimativa antes de confirmar;
  - laudo com orientações revisáveis;
  - bioimpedância com data, campos incertos e duplicata;
  - fila offline visível;
  - player de exercício que nunca sai do app.

## Decisões que preciso de você
1. **Marca:** Laranja EDN (recomendado) ou Volt; e a **nova logo** (conceito A, B ou C).
2. **Propostas com backend:** portão do Coach, data da bioimpedância, editar refeições, trechos de laudo, URLs assinadas, check-in, exames de imagem e tabela `exercise_media`.
3. **Mídia de exercícios:** origem e orçamento.
4. **Aprovação para começar a implementação** (Onda 1, segurança, antes do visual). Roteiro em `11`.

## Onde olhar
- Protótipo: `prototype/index.html` (abrir no navegador; `#/GAL` tem galeria e comparativos atual × V13 × V14).
- Mockups: `mockups/android/` e `mockups/web/` (196 + 196).
- Comparativos: `comparisons/current/` (capturas reais), `comparisons/v13/`, `comparisons/v14/`.
- Prompt mestre: `COACH-EDN-APEX-V14-CLAUDE-CODE.md`.
