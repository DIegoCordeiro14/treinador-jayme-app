# EDN — Registro de Fontes Metodológicas

| Fonte | Tipo | Acesso | Status | Observação |
|---|---|---|---|---|
| Curso EDN (Google Drive) | Curso | Requer login Google | **Inacessível** | Não contornamos autenticação. Parâmetros numéricos oficiais da EDN ficam **pendentes de validação** até o material ser fornecido ao projeto. |
| @jaymedelamadrid (YouTube) | Vídeo | Público | **Não extraído** | Transcrição com timestamp não obtida de forma confiável nesta sessão. |
| @jaymedelamadrid (Instagram) | Social | Login/dinâmico | **Não extraído** | — |
| Literatura de treino resistido | Científica | Acessível | Usada | Base para **heurísticas conservadoras** (default). **Não** representa a EDN oficial. |

**Consequência metodológica (regra do projeto):** nenhuma regra pode declarar `origin: 'edn_course'` enquanto não houver `sourceId` verificado. Todas as regras numéricas de treino estão como `origin: 'engineering_heuristic'`/`'scientific_reference'` e `verificationStatus: 'pending_review'`/`'partially_verified'`. O código espelha isso em `src/lib/edn-methodology/source-registry.ts`.
