# 12 — Critérios de aceite

Cada critério é verificável por script ou por roteiro manual descrito. "Aparelho" = Android físico; emulação de navegador **não** conta como homologação nativa.

## Globais
| # | Critério | Como verificar |
|---|---|---|
| G-01 | Nenhuma funcionalidade real removida: as 166 aplicáveis de `02-FUNCTIONAL-COVERAGE.csv` acessíveis | Roteiro por ID + `02b` |
| G-02 | 0 rolagem horizontal em 320, 360, 390, 412, 768, 1024, 1280, 1440, 1920 px | `audit-screens.mjs --strict` / `capture-v14.mjs` |
| G-03 | 0 botões/links/campos sem nome acessível; 0 texto < 12 px no app (11 px só em selos) | idem |
| G-04 | Contraste AA em texto; ≥ 3:1 em bordas de controles | tokens de `08` + verificação por amostra |
| G-05 | Estado nunca só por cor | revisão de componentes `Chip`/`Alert` |
| G-06 | Ausência de dado mostra "—"/"sem dados", nunca 0 | testes de componentes com dados vazios |
| G-07 | Zoom 200% sem perda de conteúdo; foco visível; teclado navega todas as ações | manual + Playwright |
| G-08 | `prefers-reduced-motion` respeitado | `e2e-offline.mjs` (já existe) |
| G-09 | `tsc`, build, 109 suítes `test:*`, e2e `scripts/v10/*` verdes | CI local |
| G-10 | LCP ≤ 2,5 s em todas as telas principais (390 px, CPU 4×) | `perf.mjs` |

## Treino
- Registrar série, desfazer, editar e adicionar série extra sem gravação duplicada; sugestão do motor **nunca** gravada como série feita.
- Fechar o app no meio do treino e reabrir: séries e tempo recuperados.
- Descanso continua com o app em segundo plano (horário de início persistido) — **aparelho**.
- Mídia de exercício nunca pausa timer, nunca abre fora do app, nunca mostra vídeo de outro exercício.

## Coach
- Nenhuma ação altera dados sem "Aplicar"; recusar não muda nada; aplicar gera versão e permite desfazer.
- Duplo toque em "Aplicar" não aplica duas vezes.
- Sem internet: mensagem clara; motores e registros seguem funcionando.

## Nutrição por foto
- Estimativa de kcal/macros visível **antes** de confirmar; alterar porção/preparo recalcula pelo motor.
- Trocar alimento mostra alternativas da base; item removido sai do total.
- Consentimento na primeira foto; recusa leva a texto/busca.

## Saúde e documentos
- Nenhuma restrição criada sem confirmação; cada orientação cita página/trecho (quando backend aprovado).
- Documento acessível de volta por URL assinada; exclusão remove arquivo e registro.
- Exames de imagem (se aprovados) sem qualquer interpretação automática.

## Bioimpedância
- Data obrigatória e editável; aviso de duplicata; campos incertos destacados; músculo esquelético ≠ massa magra.

## Dados e offline
- Conflito de fontes resolvido por escolha explícita; histórico preservado.
- Registro recusado pela fila fica visível com ação; nada é descartado em silêncio.

## Android (aparelho)
- Voltar fecha folha/teclado antes de sair; confirma saída do treino.
- Câmera, galeria e arquivo funcionam no WebView; permissão negada tem alternativa.
- Health Connect: conceder, negar, revogar; importação de 90 dias sem duplicar.
- GPS com tela bloqueada; corrida interrompida é restaurada.
- Notificação do fim do descanso com tela bloqueada (se M-07 implementado).
- OTA: detectar, baixar, instalar.
