# EDN — Registro de Fontes Metodológicas

| Fonte | Tipo | Acesso | Status | Observação |
|---|---|---|---|---|
| Curso EDN (Google Drive) | Curso | Requer login Google | **Inacessível** | Não contornamos autenticação. Parâmetros numéricos oficiais da EDN ficam **pendentes de validação** até o material ser fornecido ao projeto. |
| @jaymedelamadrid (YouTube) | Vídeo | Público | **Não extraído** | Transcrição com timestamp não obtida de forma confiável nesta sessão. |
| @jaymedelamadrid (Instagram) | Social | Login/dinâmico | **Não extraído** | — |
| Literatura de treino resistido | Científica | Acessível | Usada | Base para **heurísticas conservadoras** (default). **Não** representa a EDN oficial. |

**Reverificação em 30/11/2026 (Bloco 02 V9):** Drive → HTTP 302 para `accounts.google.com` (login), nenhum arquivo visível.
YouTube `/videos` → só o nome do canal ("Jayme Fisiculturismo Natural"); a lista de vídeos exige JavaScript.
Instagram → perfil público (bio, destaques "MÉTODO", "RESULTADOS", "COMECE AQUI"), sem reels/legendas sem JavaScript.
**Desbloqueio:** o dono do projeto exportar o material do curso (PDF/transcrições) para uma pasta local do repositório
fora do controle de versão (o material é proprietário e o repositório é público).

**Consequência metodológica (regra do projeto):** nenhuma regra pode declarar `origin: 'edn_course'` enquanto não houver `sourceId` verificado. Todas as regras numéricas de treino estão como `origin: 'engineering_heuristic'`/`'scientific_reference'` e `verificationStatus: 'pending_review'`/`'partially_verified'`. O código espelha isso em `src/lib/edn-methodology/source-registry.ts`.
