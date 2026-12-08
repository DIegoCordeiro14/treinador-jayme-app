# 05 — Propostas de melhoria

Classificação: **P0** crítica · **P1** alta · **P2** média · **P3** evolução futura. Esforço: P (≤ 1 dia), M (2–4 dias), G (≥ 1 semana). "Backend" = exige mudança de API, banco ou motor → **proposta separada com aprovação**, fora do escopo visual.

Nenhuma funcionalidade existente é removida. Onde o V14 reorganiza, a função continua acessível (ver `09-ROUTE-MATRIX.md`).

| ID | Melhoria | Prior. | Esforço | Impacto no atleta | Riscos / dependências | Jornada V14 |
|---|---|---|---|---|---|---|
| M-01 | **Portão de confirmação para ações do Coach**: o chat devolve a ação como proposta (cartão com antes → depois, motivo, escopo); só aplica com "Aplicar"; "Desfazer" pelo histórico de versões | P0 | M | Evita mudanças no plano, metas e condições sem querer | **Backend**: separar "propor" de "aplicar" em `ai-coach`/`apply-action` | J37 (ação proposta/aplicada), J33 |
| M-02 | Condição física sugerida pelo Coach entra como **pendente** até confirmação | P0 | P | Restrição errada não bloqueia exercícios | Backend (mesmo de M-01) | J33 |
| M-03 | Bioimpedância com **data obrigatória**, confiança e origem por campo, alerta de faixa e de duplicata | P1 | M | Estado atual deixa de ser contaminado por relatório antigo | Backend: aceitar `measured_at`, dedup | J30 |
| M-04 | Refeição por foto mostra **kcal/macros antes de confirmar**, alternativas do alimento, preparo editável, sugestões de "pode ter faltado" (óleo, molho, bebida) | P1 | M | Registro mais fiel; menos surpresa | Front (motor já calcula) | J26 |
| M-05 | **Consentimento** antes de enviar foto de refeição e laudo para IA; opção de não guardar a foto | P1 | P | LGPD; confiança | Texto jurídico a validar | J26, J34 |
| M-06 | Fila offline: registro recusado fica **visível** com "entrar de novo" ou "excluir" | P1 | P | Nenhum treino some em silêncio | Front + `offline-queue.ts` | J49 |
| M-07 | Entregar notificações (fim do descanso, lembrete) ou **esconder** as opções até existir entrega | P1 | M | Para de prometer o que não acontece | Plugin LocalNotifications no build Android (CI) | J46, J13 |
| M-08 | Mídia de exercício: esconder links de busca, corrigir 3 quebrados e 6 suspeitos, unificar 6 duplicados; **nunca abrir YouTube fora do app** durante o treino | P1 | P | Remove demonstração errada no treino | Dados do catálogo | J12, J18, J19 |
| M-09 | `ExerciseMediaPlayer` único + mídia própria/licenciada (loop MP4 3–8 s + capa WebP), começando pelos 84 exercícios usados | P1 | G | Técnica visível sem sair do app | Licença, revisor com CREF, orçamento, tabela `exercise_media` (backend) | J12, J13, J18, J19, J10 |
| M-10 | Mostrar **o que a restrição bloqueou** no plano (lista do motor de segurança) | P2 | P | Entender por que um exercício sumiu | Expor resultado de `evaluateExerciseSafety` (leitura) | J33 |
| M-11 | Histórico de refeições com **editar/excluir** | P2 | M | Corrigir erros de registro | Backend (update/delete em `food_logs` com RLS) | J25 |
| M-12 | Laudos: citar **página e trecho**, aceitar/editar/descartar por orientação, prazo | P2 | M | Restrição rastreável ao documento | Backend: retornar trechos na extração | J34 |
| M-13 | Fotos e documentos visíveis de volta via **URL assinada**; limite de tipo/tamanho nos buckets | P2 | P | Acesso ao próprio documento; segurança | Migração de storage (aprovação) | J30, J34, J25 |
| M-14 | Comparar **duas avaliações quaisquer** de bioimpedância, com aviso de aparelho diferente | P2 | P | Comparação honesta | Front | J30 |
| M-15 | Importar ficha com **revisão estruturada** (hoje só pelo chat) | P2 | M | Menos erro de interpretação | Reaproveita `extract-workout` | J09 |
| M-16 | Calendário: "Programar/Reprogramar" visível e semana em lista no celular | P2 | P | Planejamento mais claro | Front | J06 |
| M-17 | Central de dados com nome da métrica, fonte em PT-BR e conflito "Usar X / Usar Y" (feito no V10) mantida e levada ao Início | P2 | P | Confiança nos números | Front | J39, J04 |
| M-18 | Remover árvore de rotas legada `src/app/(app)` (17 páginas) após confirmar que não há links externos | P2 | M | Menos regressões; build menor | Redirecionamentos 301 | — |
| M-19 | Consolidar chamadas de dados por tela (31–53 requisições) e reduzir LCP da Nutrição (3,2 s) | P2 | M | App mais rápido no 4G | Cache/TanStack Query; sem mudar contratos | J24, J04 |
| M-20 | Prontidão: manter o cálculo automático e oferecer **check-in opcional** de 10 s | P3 | M | Ajuste fino quando o relógio falta | Backend (gravar check-in) | J11 |
| M-21 | Exames de imagem (raio-X) como **arquivo + visualizador**, sem interpretação automática | P3 | G | Documentos de saúde num só lugar | Nova tabela/bucket, LGPD, aprovação de produto | J36 |
| M-22 | Tema Volt como opção de aparência (se aprovado) | P3 | M | Personalização | Ícones e splash alternativos | DS |
| M-24 | **Nova logo** (conceito Progressão): unifica o ícone instalado (hoje raio azul genérico) e o logo interno (hoje “E” em quadrado laranja) | P2 | P | Uma marca só, reconhecível no celular | Troca de ícone do APK exige aprovação; busca INPI | LOGO (`14-LOGO-PROPOSAL.md`) |
| M-23 | Desconfortos: tela de histórico e sugestão de virar condição | P3 | P | Padrões de dor visíveis | Leitura de `workout_discomfort_logs` | J35 |

Total: **24 melhorias** (2 P0 · 7 P1 · 11 P2 · 4 P3). Das 23, **10 dependem de backend** e precisam de aprovação separada antes de qualquer migração.
