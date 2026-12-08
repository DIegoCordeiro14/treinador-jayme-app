# EDN — Registro de Fontes Metodológicas

| Fonte | Tipo | Acesso | Status | Observação |
|---|---|---|---|---|
| Curso EDN (Google Drive) | Curso | Conector Google Drive autorizado pelo dono | **Acessível (2026-12-08)** | PDFs lidos e 38 vídeos de execução identificados em `docs/exercise-motion/06-METHODOLOGY-VALIDATION.csv` (37/175 orientações `verificado_na_fonte`). Vídeos ainda não transcritos. Nada foi copiado para o repositório (material proprietário). |
| @jaymedelamadrid (YouTube) | Vídeo | Público | **Não extraído** | Transcrição com timestamp não obtida de forma confiável nesta sessão. |
| @jaymedelamadrid (Instagram) | Social | Login/dinâmico | **Não extraído** | — |
| Literatura de treino resistido | Científica | Acessível | Usada | Base para **heurísticas conservadoras** (default). **Não** representa a EDN oficial. |

**Reverificação em 30/11/2026 (Bloco 02 V9):** Drive → HTTP 302 para `accounts.google.com` (login), nenhum arquivo visível.
YouTube `/videos` → só o nome do canal ("Jayme Fisiculturismo Natural"); a lista de vídeos exige JavaScript.
Instagram → perfil público (bio, destaques "MÉTODO", "RESULTADOS", "COMECE AQUI"), sem reels/legendas sem JavaScript.
**Atualização 2026-12-08 (Fase 24):** o Drive passou a ser lido pelo conector autorizado do dono do projeto; ver tabela acima.

**Desbloqueio anterior proposto:** o dono do projeto exportar o material do curso (PDF/transcrições) para uma pasta local do repositório
fora do controle de versão (o material é proprietário e o repositório é público).

**Consequência metodológica (regra do projeto):** nenhuma regra pode declarar `origin: 'edn_course'` enquanto não houver `sourceId` verificado. Todas as regras numéricas de treino estão como `origin: 'engineering_heuristic'`/`'scientific_reference'` e `verificationStatus: 'pending_review'`/`'partially_verified'`. O código espelha isso em `src/lib/edn-methodology/source-registry.ts`.
