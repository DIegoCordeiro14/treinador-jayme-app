# 03a — Auditoria dos fluxos especializados (Nutrition Vision, laudos, raio-X, bioimpedância)

> Escopo: app vivo em `src/app/app/*`, APIs em `src/app/api/**`, componentes em `src/components/**`.
> Auditoria **somente leitura** (código + consultas SQL read-only no Supabase `udetswmnejfqtetvjpjz`: buckets, políticas de storage e de tabelas, colunas e índices). Nenhuma API do app nem serviço de IA foi chamado. Nenhum dado pessoal foi lido.
> Legado `src/app/(app)/*` existe (dashboard, evolucao, perfil, treinos etc.), mas não foi auditado — apenas registrado.
> Data: 01/12/2026.

Regra de arquitetura usada como régua: **"a IA interpreta, motores determinísticos calculam"**, **confirmação antes de persistir**, **estimativa exibida como estimativa**, **sem diagnóstico clínico**, **sem restrição automática a partir de interpretação não confirmada**.

---

## 0. Infraestrutura compartilhada (evidência de banco)

| Item | Estado real | Evidência |
|---|---|---|
| Bucket `meal-photos` | **Privado**, `file_size_limit = null`, `allowed_mime_types = null` | `storage.buckets` |
| Bucket `medical-docs` | **Privado**, `file_size_limit = null`, `allowed_mime_types = null` | `storage.buckets` |
| Bucket `avatars` | Público, 5 MB, só imagens | `storage.buckets` |
| Políticas de storage (`meal-photos`, `medical-docs`) | SELECT/INSERT/DELETE por `owner = auth.uid()`; **sem UPDATE** | `pg_policies` schema `storage` |
| Políticas de tabela | `physical_conditions`, `physical_condition_documents`, `food_logs`, `bioimpedance_data`, `nutrition_vision_events`: política `ALL` com `auth.uid() = user_id`. `athlete_measurements`: 4 políticas por comando | `pg_policies` schema `public` |
| Signed URLs | **Nenhum uso** de `createSignedUrl` em `src/` — fotos e documentos gravados nunca são exibidos de volta | grep em `src/` |
| Validação de payload de IA | `imageOrTextBody`: base64 ≤ 7.000.000 caracteres (~5 MB binário), `mediaType` ≤ 40 caracteres (texto livre, sem allowlist), texto ≤ 15.000 | `src/lib/api/validate.ts:62-70` |
| Provedor de IA | Anthropic `claude-haiku-4-5-20251001` nas três rotas de visão; prompts inline no próprio `route.ts` | ver cada fluxo |
| Exclusão de conta | Remove `meal-photos` e `medical-docs` (+1 nível de subpasta) e tabelas relacionadas | `src/app/api/delete-account/route.ts:29-31,48-51` |
| Fila offline | `insertOrQueue` com `id` gerado no cliente (`newId()`) → reenvio da fila é idempotente por PK | `src/lib/offline-queue.ts`, usos em `meal-logger.tsx:173`, `evolucao/page.tsx:436` |

Observação de plataforma: os uploads trafegam como JSON base64 dentro do corpo da requisição. Na Vercel o corpo de função tem limite de plataforma (~4,5 MB), mais restritivo que o `max(7_000_000)` do schema — arquivos de ~3,3 MB ou mais tendem a falhar com erro genérico. A confirmar em produção.

---

## 1. Reconhecimento alimentar por foto (Nutrition Vision) + voz/texto/manual

### 1.1 Tabela de etapas

| Etapa | Existe? | Evidência | Observação |
|---|---|---|---|
| Ponto de entrada | Sim | `src/app/app/nutricao/page.tsx:23,389`; botões Foto/Voz/Manual em `src/components/edn/meal-logger.tsx:203-209` | Modal único para os 4 caminhos |
| Captura por câmera | Sim (web) | `meal-logger.tsx:235` `<input type="file" accept="image/*" capture="environment">` | Sem Capacitor Camera; sem escolha explícita câmera × galeria (no Android o `capture` tende a forçar câmera) |
| Galeria | Parcial | mesmo input | Depende do WebView/navegador; não há botão "Galeria" separado |
| Normalização de imagem | Sim | `meal-logger.tsx:99-112` converte para JPEG ≤1280 px q=0,82 (inclusive HEIC quando o WebView decodifica) | Fallback envia o arquivo bruto com `file.type` (`:117-124`) |
| Validação de MIME/tamanho no cliente | Parcial | Só a conversão; nenhum limite explícito | — |
| Validação no servidor | Parcial | `validate.ts:62-66`; `analyze-meal/route.ts:31-33` troca MIME não suportado por `image/jpeg` | MIME desconhecido é "forçado" a JPEG em vez de rejeitado |
| Voz | Sim | `meal-logger.tsx:130-138` Web Speech API (`pt-BR`) | Em WebView Android `SpeechRecognition` geralmente inexistente → cai em "Voz indisponível" |
| Texto livre | Sim | `meal-logger.tsx:238-240` | — |
| Busca manual na base | Sim | `meal-logger.tsx:56-67,243-250`; `src/app/api/nutrition/foods/route.ts:20-58` | Base própria + fallback Open Food Facts (timeout 6 s) |
| Modelo de IA / prompt | Sim | `analyze-meal/route.ts:37-60` (prompt inline), modelo `claude-haiku-4-5-20251001` | Prompt proíbe kcal/macros/diagnóstico e pede `confidence` e `null` quando incerto |
| IA calcula números persistidos? | **Não** (correto) | IA devolve só `candidate_name`, `estimated_quantity`, `unit`, `preparation`, `confidence` (`:71-78`) | kcal/macros vêm da base `foods` × motor determinístico `src/lib/edn/nutrition-calculation-engine.ts` (`calculateMeal`, `toBaseAmount :64-72`, `preparationFactor :55-60`) |
| Esquema de extração | Sim | `{description, items[], notes}` | Sem schema zod na resposta da IA; parse por regex `\{[\s\S]*\}` (`:66-70`) |
| Lista de alimentos identificados | Sim | `meal-logger.tsx:274-291` | Mostra nome + bolinha de confiança 🟢🟡🔴 |
| Vínculo candidato → alimento da base | Parcial | `resolveCandidate` pega **o 1º resultado** da busca (`:70-72,82-85`) | Substituição silenciosa (ex.: "arroz branco" → primeiro item que casar); sem lista de alternativas |
| Porções editáveis | Sim | quantidade + unidade (`:282-285`) | Unidades caseiras com gramaturas fixas (`un = 50 g` para qualquer alimento) — `nutrition-calculation-engine.ts:49-51` |
| Adicionar/remover ingrediente | Sim | adicionar via busca (`:62-67`); remover (`:289`) | Não há "trocar alimento" na linha; item sem base exige excluir e buscar de novo |
| Ingredientes ocultos (óleo/molho) | Parcial | só texto livre em `notes` (`:253`) | Nenhum atalho "adicionar óleo/molho"; não entra no cálculo a menos que o usuário busque |
| Modo de preparo | Parcial | IA sugere `preparation`; motor aplica fator (frito ×1,35 etc.) | **Preparo não é exibido nem editável** na revisão, mas altera kcal |
| Exibição de incerteza | Parcial | bolinha colorida + `notes` + `disclaimer` da API (o disclaimer **não é renderizado** pelo componente) | Sem faixa (ex.: 450–600 kcal); `confidenceLevel` calculado mas não mostrado antes de salvar |
| Totais antes de confirmar | **Não** | kcal/macros só aparecem **depois** de salvar (`:256-261`) | Usuário confirma sem ver o impacto numérico |
| Confirmação antes de persistir | Sim | botão "Confirmar refeição" (`:292`), bloqueado se algum item tem `calories === 0` | — |
| Persistência | Sim | `food_logs` (cliente, via `insertOrQueue`, `:164-173`); `user_food_preferences`, `user_meal_templates` (`:178-182`) | Rota `POST /api/nutrition/log-meal` existe mas **não é chamada** pelo app (código paralelo) |
| Foto armazenada | Sim | `meal-photos/{uid}/{uuid}.jpg` (`:155-162`); `food_logs.photo_path` só na 1ª linha | Nunca exibida depois (sem signed URL); upload só online; se a fila offline segurar o registro, a foto é perdida |
| Telemetria | Sim | `nutrition_vision_events` (`:92,175`) — só contagens, confiança média, latência | Sem conteúdo da refeição: OK para privacidade |
| Idempotência | Parcial | PK gerada no cliente + botão desabilitado durante `busy` | Reabrir o modal e confirmar de novo duplica (sem chave natural) |
| Atualização dos totais do dia | Sim | `meal-logger.tsx:185-197` (`compareToTargets` contra `/api/autopilot`); página recarrega `loadConsumedToday` (`nutricao/page.tsx:112,389`) | — |
| Histórico de refeições | **Não** | Nenhuma tela lista `food_logs`; `deleteMeal` em `nutricao/page.tsx:287-290` remove refeição **do plano**, não do log | Usuário não consegue ver/editar/excluir um registro |
| Histórico de fotos | **Não** | — | — |
| Exclusão | **Não** (só exclusão de conta) | — | Foto órfã se insert falhar no caminho cliente (sem limpeza, ao contrário de `log-meal/route.ts:57-60`) |
| Erros | Parcial | toast genérico; 422 quando não há JSON; offline → busca falha silenciosa | Sem estado de timeout dedicado; IA sem resposta = "Erro ao analisar" |
| Integração | Sim | `food_logs` lido por autopilot, nutrition-diagnosis, calibration, consistency, athlete-360, progress/evolution-intelligence | — |

### 1.2 Riscos

| Sev. | Tipo | Risco | Evidência |
|---|---|---|---|
| P1 | Correção | Usuário confirma sem ver kcal/macros; substituição silenciosa do candidato pelo 1º resultado da base pode gravar alimento errado | `meal-logger.tsx:70-85,256-292` |
| P1 | Correção | Fator de preparo invisível altera kcal (até ×1,5) sem o usuário poder ver/corrigir | `nutrition-calculation-engine.ts:55-60` |
| P2 | Correção | `un`/`fatia` com gramatura fixa genérica (50 g/30 g) para qualquer alimento | `nutrition-calculation-engine.ts:49-51` |
| P2 | Privacidade | Fotos de refeição retidas indefinidamente, sem finalidade visível (nunca exibidas), sem exclusão individual, sem consentimento explícito de envio da imagem a provedor de IA externo | `meal-logger.tsx:155-162`; ausência de `createSignedUrl` |
| P2 | Produto | Sem histórico/edição/exclusão de `food_logs` | grep `food_logs` em `src/app/app` |
| P3 | Segurança | Termo de busca interpolado em filtro PostgREST `.or(name.ilike.%${q}%,...)` sem escape (vírgula/parênteses alteram o filtro; impacto limitado pela RLS de leitura da base `foods`) | `foods/route.ts:22-24` |
| P3 | Manutenção | Rota `log-meal` duplicada e não usada (dois caminhos de persistência divergentes) | `log-meal/route.ts` |
| P3 | Robustez | Bucket sem limite de tamanho/MIME | `storage.buckets` |

### 1.3 Estados ausentes
Totais estimados antes de confirmar; faixa de incerteza; "trocar alimento" com alternativas; editar preparo; sugestão de ocultos (óleo/molho/açúcar); timeout da IA; sem conexão na análise (hoje toast genérico); foto ilegível/sem comida (só toast); histórico do dia/semana com edição e exclusão; galeria de fotos; voz indisponível no Android como estado de tela (hoje só toast).

---

## 2. Documentos médicos / laudos / condições físicas

### 2.1 Tabela de etapas

| Etapa | Existe? | Evidência | Observação |
|---|---|---|---|
| Ponto de entrada | Sim | `src/app/app/condicoes/page.tsx:95-101` ("Adicionar condição" + "Enviar documento") | Também via chat do Coach (ver risco P1) |
| Captura | Parcial | `condicoes/page.tsx:100` `<input type="file" accept="image/*,application/pdf">` | Sem `capture`, sem câmera dedicada, sem multipágina |
| Validação cliente | **Não** | `analyzeDoc` lê qualquer arquivo em base64 (`:42-46`) | Sem conversão HEIC→JPEG, sem limite de tamanho |
| Validação servidor | Parcial | `validate.ts:62-66`; `analyze-document/route.ts:33-38` repassa `mediaType` cru ao provedor | MIME não suportado vira erro 500 com `e.message` do SDK exposto ao cliente (`:95-96`) |
| Modelo / prompt | Sim | `analyze-document/route.ts:39-66`, `claude-haiku-4-5-20251001` | Prompt: "NÃO diagnostica", "nunca afirme lesão", "só o EXPLÍCITO", raio-X sem laudo → `imagem_sem_laudo` |
| Normalização determinística | Sim | `normalizeRegion`/`normalizeSide` de `src/lib/edn/condition-mapping.ts` (`:73-75`) | Boa prática: IA sugere, motor normaliza |
| Esquema extraído | Sim | `documentType, bodyRegion, side, procedureOrCondition, date, restrictedMovements, allowedMovements, trainingRecommendations, undetermined, confidence, summary, requiresProfessionalReview` (`:79-91`) | — |
| Citação de página/trecho | **Não** | Esquema não tem `page`/`quote` | Não há como o usuário conferir de onde veio cada restrição |
| Exibição de incerteza | Parcial | `undetermined` e aviso de revisão profissional exibidos (`condicoes/page.tsx:133-137`) | `confidence` **não é mostrado**; `trainingRecommendations` e `date` são **descartados** |
| Revisão/edição | Sim | formulário pré-preenchido editável (`:52,139-161`) | Restrições como texto livre separado por vírgula |
| Confirmação antes de persistir | Sim | "Confirmar informações" (`:163`); análise **não** grava nada (`analyze-document/route.ts:12-13`) | Correto |
| `user_confirmed` | Sim (sempre `true`) | página envia `user_confirmed: true` (`:66`); API usa `?? true` como default (`physical-conditions/route.ts:39`) | Não existe estado intermediário "sugerida, não confirmada" no fluxo de documento |
| `professional_validated` | Parcial | coluna e badge existem (`condicoes/page.tsx:83-86`) | **Nenhuma UI** para marcar; só via PATCH |
| Persistência | Sim | `physical_conditions` (`route.ts:23-43`); arquivo em `medical-docs/{uid}/{condId}/{uuid}.{ext}` + `physical_condition_documents` (`:49-62`) | Upload best-effort: falha silenciosa (condição salva sem documento) |
| Texto extraído | Parcial | `ai_extracted_text` recebe `raw_text` = **saída JSON da IA**, não OCR (`analyze-document/route.ts:92`; `condicoes/page.tsx:51`) | Nome do campo engana; `medical_notes` recebe o resumo da IA |
| Validação do corpo do POST | **Não** | `physical-conditions/route.ts:22` `req.json()` sem zod | Campos livres; `document.base64` sem limite próprio |
| Edição posterior | **Não** (UI) | PATCH existe (`route.ts:69-82`) mas a página não usa | Usuário só pode excluir e recriar |
| Histórico / visualizar documento | **Não** | lista só condições ativas (`route.ts:11-12`); sem signed URL | Documento armazenado é inacessível ao próprio usuário |
| Exclusão | Sim | `DELETE` remove arquivos e a condição (`route.ts:85-98`; UI `condicoes/page.tsx:77-81`) | Linhas de `physical_condition_documents` dependem de FK/cascata (não verificada) |
| Idempotência | Parcial | botão desabilitado durante `saving` | Reenvio após erro de rede duplica condição e upload |
| Integração com treino | Sim | `generate-workout/route.ts:312-337` → `evaluateExerciseSafety` (`src/lib/edn/physical-condition-engine.ts:43-54`) remove exercícios em conflito **antes** da IA | Filtro usa `userConfirmed !== false` (nulo conta como confirmado) |
| Outras integrações | Sim | `ai-coach/route.ts:79-90`, `athlete-360:197`, `autopilot:265`, `cardio-intelligence:41`, `athlete-timeline:36` | — |
| Logs | OK | nenhum `console.log` de conteúdo nas rotas | — |

### 2.2 Riscos

| Sev. | Tipo | Risco | Evidência |
|---|---|---|---|
| P1 | Segurança clínica | O Coach (chat de IA) grava condições/restrições diretamente a partir da própria resposta, com `user_confirmed: true` e `source: 'coach'`; a "confirmação" existe só como instrução no prompt, não como portão de UI | `ai-coach/route.ts:203-214`; `workout-actions.ts:600-615,640-645`; `ai-coach/agents.ts:161` |
| P1 | Privacidade (LGPD art. 11) | Laudos (dado sensível de saúde) enviados a provedor de IA externo sem consentimento específico na tela; armazenados sem prazo de retenção | `condicoes/page.tsx:46`; `physical-conditions/route.ts:49-62` |
| P2 | Correção | Sem citação de página/trecho; `confidence`, `date` e `trainingRecommendations` descartados na revisão | `condicoes/page.tsx:51-52` |
| P2 | Correção | API trata ausência de `user_confirmed` como confirmado (`?? true`) e o motor trata `null` como confirmado | `physical-conditions/route.ts:39`; `physical-condition-engine.ts:54` |
| P2 | Robustez | Sem validação de MIME/tamanho; HEIC/arquivos grandes falham com mensagem técnica; erro interno do SDK exposto | `analyze-document/route.ts:33-38,95-96` |
| P2 | Produto | Documento armazenado não pode ser visto, nem a condição editada | ausência de signed URL; PATCH sem UI |
| P3 | Dados | `ai_extracted_text` guarda saída da IA, não o texto do documento | `condicoes/page.tsx:51` |
| P3 | Robustez | Bucket `medical-docs` sem limite/allowlist | `storage.buckets` |

### 2.3 Estados ausentes
Consentimento de envio a IA; documento ilegível (hoje 422 genérico); PDF multipágina com progresso; timeout; arquivo grande demais; tipo inválido; "sugestão pendente" (não confirmada); trecho-fonte por restrição; validação por profissional; edição; condição encerrada/liberada; histórico com documentos e datas; visualização segura do arquivo.

---

## 3. Raio-X / exames de imagem

**Conclusão: não existe suporte dedicado.** O único ponto de contato é o fluxo genérico de documento da seção 2, que aceita `image/*` e cujo prompt prevê `document_type = "raio_x"` e `"imagem_sem_laudo"` com instrução de não determinar restrições a partir da imagem (`analyze-document/route.ts:43,47`). Busca por `raio|x-ray|xray|radiograf|dicom` em `src/` não encontra nada além desse prompt.

| Etapa | Existe? | Evidência | Observação |
|---|---|---|---|
| Central de exames | Não | — | — |
| Captura dedicada de exame de imagem | Não | só `condicoes/page.tsx:100` (genérico) | Sem DICOM, sem multiarquivo |
| Visualizador (zoom/pan/contraste) | Não | nenhum uso de signed URL | Imagem enviada nunca é exibida |
| Associação exame ↔ laudo | Não | `physical_condition_documents` liga documento → condição, não exame → laudo | — |
| Metadados (data do exame, modalidade, região, lado, instituição) | Não | só `document_type` sugerido pela IA | — |
| Revisão do exame | Não | — | — |

Riscos: **P1** — a mesma rota aceita uma radiografia e a manda para um modelo de visão genérico. O prompt é conservador, mas nada na UI diz que **a interpretação automática de radiografia não é laudo nem diagnóstico**; o resultado aparece no mesmo formulário que gera restrições de treino. Qualquer tela futura deve tratar a imagem apenas como **arquivo anexado**, nunca interpretá-la; as restrições só podem vir de laudo textual confirmado ou de entrada manual do usuário/profissional.

---

## 4. Bioimpedância

### 4.1 Tabela de etapas

| Etapa | Existe? | Evidência | Observação |
|---|---|---|---|
| Ponto de entrada | Sim | `src/app/app/evolucao/page.tsx:525` (botão), diálogo `:1090-1155`, aba padrão `bioimpedancia` (`:293`) | — |
| Captura | Parcial | `<input type="file" accept="image/*,application/pdf">` (`:1103-1108`) | Sem câmera direta, sem HEIC→JPEG, sem limite no cliente |
| Extração (OCR via IA) | Sim | `src/app/api/extract-bioimpedance/route.ts:23-50`, `claude-haiku-4-5-20251001`, prompt inline `:38-40` | Sem confiança por campo, sem unidade, sem trecho-fonte; resposta da IA não validada (nem faixa, nem tipo) |
| IA calcula números persistidos? | **Parcial (transcrição)** | A IA **lê** valores do relatório; não calcula | Aceitável como transcrição, mas sem verificação determinística de coerência (ex.: gordura kg ≈ peso × %G) |
| Identificação do equipamento | Parcial | campo `source` sugerido pela IA; texto livre com default "Zepp Life" (`:391,1127-1131`, `:421`) | Sem catálogo de equipamentos; comparações entre aparelhos diferentes não são sinalizadas |
| Revisão/edição | Sim | 11 campos editáveis (`:1137-1150`) | `body_score`/`body_type` extraídos mas **não salvos** (`:419-434`); colunas segmentares (`seg_*`) existem no banco e são ignoradas |
| Data da avaliação | **Não** | formulário não tem data; `measured_at date default CURRENT_DATE` (banco) | Importar um relatório antigo grava com a data de hoje → série histórica e "peso atual" errados |
| Confirmação antes de persistir | Sim | "Salvar Bioimpedância" (`:1153`) | Botão sem estado de carregamento/desabilitado → duplo toque duplica |
| Entrada manual | Sim | mesmo diálogo | — |
| Validação de faixas | **Não** | `toNum` só faz parse (`:418`) | Aceita 900 kg, gordura 300 % |
| Persistência | Sim | `bioimpedance_data` via `insertOrQueue` (`:436`) | Não grava em `athlete_measurements` |
| Dedup | **Não** | índice `(user_id, measured_at)` não é único; sem checagem | — |
| Arquivo original / proveniência | **Não** | imagem não é armazenada; nenhuma coluna distingue "extraído por IA" × "digitado" | `source` mistura aparelho e origem |
| Massa muscular × massa magra | Parcial | colunas e campos separados (`skeletal_muscle_mass_kg` × `lean_mass_kg`) | **Conflação**: `lean: b.lean_mass_kg ?? b.skeletal_muscle_mass_kg` (`:147`) e depois `currentMuscleKg={bioWeight.lean ?? …}` (`:275`) — massa magra exibida/projetada como "músculo" |
| Comparação entre avaliações | Parcial | delta última × penúltima (`:478-479,637`); tabela de histórico (`:658-675`) | Sem seleção de datas, sem aviso de aparelho diferente, sem condições da medida (jejum, hidratação, horário) |
| Exclusão/edição de avaliação | **Não** | sem `.delete()`/`.update()` em `bioimpedance_data` | — |
| Integração com estado corporal | Sim | `collectBodyMeasurements` (`src/lib/athlete-data/athlete-measurements-repo.ts:24-48`); `body-metrics-unifier.ts` (bioimpedância com prioridade); `realtime-sync.ts:20,39`; evento `BIOIMPEDANCE_IMPORTED` (`evolucao/page.tsx:438`) | — |
| Integração com nutrição | Sim | após salvar dispara `POST /api/generate-nutrition` automaticamente (`:444-457`); metas vêm de `computeNutritionTargets` (determinístico, `generate-nutrition/route.ts:5,59`) | Recalcula plano sem perguntar; com data errada (acima) recalcula a partir de dado incorreto |
| Logs | Parcial | `console.error('[extract-bioimpedance] error:', err)` (`route.ts:52`) | Só o objeto de erro, não o conteúdo — risco baixo |

### 4.2 Riscos

| Sev. | Tipo | Risco | Evidência |
|---|---|---|---|
| P1 | Correção | Sem campo de data: avaliação retroativa gravada como de hoje e passa a ser o "estado atual" que alimenta nutrição e Data Hub | banco `measured_at default CURRENT_DATE`; `evolucao/page.tsx:419-436` |
| P1 | Correção | Massa magra usada como massa muscular em projeções | `evolucao/page.tsx:147,275` |
| P2 | Correção | Valores da IA sem validação de faixa/coerência nem confiança por campo; usuário pode salvar leitura errada sem perceber | `extract-bioimpedance/route.ts:46-50`; `evolucao/page.tsx:418` |
| P2 | Dados | Duplicatas (duplo toque, reimportação) sem dedup | `:1153`; índice não único |
| P2 | Proveniência | Não guarda arquivo nem marca "extraído por IA × manual"; comparação entre aparelhos diferentes sem aviso | `:421` |
| P2 | Produto | Sem edição/exclusão de avaliação | — |
| P3 | Privacidade | Relatório (dado de saúde) enviado a provedor externo sem aviso de consentimento | `:383-387` |

### 4.3 Estados ausentes
Data/hora da avaliação; aparelho (catálogo); condições da medida; confiança por campo e campos "não encontrados"; valor fora de faixa; duplicata detectada ("já existe avaliação em DD/MM"); comparação com seleção de datas e aviso de aparelho diferente; edição/exclusão; arquivo original; diferença explícita músculo esquelético × massa magra.

---

## 5. Android (Capacitor WebView)

| Item | Estado | Evidência |
|---|---|---|
| Projeto Capacitor no repositório | **Não** — vive em repositório separado do wrapper; aqui só arquivos de referência | `native/README.md:3`; sem `capacitor.config.*`, sem `@capacitor/*` no `package.json` |
| Handler nativo de file chooser (`onShowFileChooser`) | **Não verificável aqui** | Nenhum `.java/.kt` com `WebChromeClient` em `native/android/`. O `BridgeWebChromeClient` padrão do Capacitor trata `<input type="file">`, mas o comportamento com `capture` depende da permissão de câmera |
| Permissão `CAMERA` | **Ausente** | `native/android/AndroidManifest.reference.xml` (48 linhas) declara localização, notificações, Health Connect, foreground service — nenhuma `CAMERA`/`READ_MEDIA_IMAGES` |
| `@capacitor/camera` | Não usado | grep |
| `first-launch-permissions` | Pede localização, notificações e Health Connect; **não pede câmera** | `src/components/edn/first-launch-permissions.tsx:41-51` |
| Voz | Web Speech API normalmente indisponível no WebView Android | `meal-logger.tsx:132-133` |

Risco **P1** (a confirmar em aparelho): no APK, "Foto" com `capture="environment"` pode abrir só a galeria, falhar silenciosamente ou não abrir nada sem `CAMERA` declarada. Recomenda-se QA em dispositivo real e, se necessário, `@capacitor/camera` com escolha explícita Câmera/Galeria e pedido de permissão contextual (no momento do uso, não no primeiro lançamento).

---

## 6. Jornadas V13 (81–100) × realidade

Fonte: `apex-v13.html`, array `D`, índices 80–99. O próprio protótipo já admite: "Radiografia: visualização e associação ao laudo. Suporte real a verificar."

| # | Jornada V13 | Realidade | Classificação |
|---|---|---|---|
| 81 | Central de exames | Não existe; só a lista de condições | **Nova** |
| 82 | Captura de raio-X | Só upload genérico em Condições | **Nova** (sobre base parcial) |
| 83 | Visualizador de radiografia | Não existe (nenhum signed URL) | **Nova** |
| 84 | Associar laudo | Não existe | **Nova** |
| 85 | Revisão do exame (metadados) | Não existe | **Nova** |
| 86 | Importar laudo médico | `condicoes/page.tsx:98-101` | **Real** |
| 87 | Extração de laudo ("texto extraído e fonte") | Extração estruturada sim; texto-fonte/trecho não | **Parcial** |
| 88 | Revisão de restrições | Formulário editável + confirmação | **Real** (falta fonte/confiança) |
| 89 | Restrições no treino | `generate-workout` + `physical-condition-engine` | **Real** (sem tela que mostre "o que foi bloqueado e por quê") → Parcial na UI |
| 90 | Histórico médico | Só condições ativas; documentos inacessíveis | **Parcial** |
| 91 | Captura de bioimpedância | Upload em Evolução | **Real** |
| 92 | Processamento OCR | Extração via IA (sem confiança/fonte por campo) | **Parcial** |
| 93 | Revisão de métricas (valores e unidades) | Campos editáveis; sem unidades/data/faixa | **Parcial** |
| 94 | Comparar bioimpedâncias (selecionar datas) | Só última × penúltima + tabela | **Parcial** |
| 95 | Foto da refeição (câmera ou galeria) | `capture` web; galeria implícita | **Parcial** (Android a verificar) |
| 96 | Reconhecimento alimentar | `analyze-meal` + lista de candidatos | **Real** |
| 97 | Editor de porções ("recalcular") | Quantidade/unidade editáveis; sem recálculo visível | **Parcial** |
| 98 | Calorias e macros (estimativa revisável) | Só após salvar | **Parcial** |
| 99 | Confirmar refeição | Botão de confirmação + cálculo determinístico | **Real** |
| 100 | Histórico de fotos | Fotos gravadas, nunca exibidas | **Nova** (backend parcial) |

Jornadas "Nova" exigem aprovação de produto **e** backend (tabelas/buckets/políticas/signed URLs) antes de entrar no V14 como funcionalidade real; no protótipo devem aparecer marcadas como "conceito".

---

## 7. UX ideal proposta para o V14 (telas e estados)

Princípios aplicados em todas: (a) IA sugere, motor determinístico calcula; (b) nada persiste sem tela de confirmação; (c) toda estimativa mostra faixa/confiança e origem; (d) nenhuma linguagem diagnóstica; (e) restrição de treino só nasce de confirmação explícita; (f) consentimento claro antes de enviar imagem/documento a serviço de IA; (g) erros com saída manual sempre disponível.

### 7.1 Nutrition Vision
1. **Registrar refeição** — escolha Câmera / Galeria / Voz / Texto / Buscar / Refeição habitual. Estados: permissão de câmera negada (instrução + galeria), voz indisponível (cai para texto), offline (só manual e habituais).
2. **Consentimento (1ª vez)** — "a foto é enviada para análise automática; você pode não guardar a foto". Toggle "guardar foto no histórico".
3. **Analisando** — progresso com cancelar; timeout (15 s) → "tentar de novo / registrar manualmente".
4. **Alimentos identificados** — cada item: nome da base + alternativas ("é isto?"), confiança em texto (alta/média/baixa), preparo editável, porção editável com equivalência em gramas; seção "pode ter ficado de fora": óleo, molho, açúcar, bebida (adicionar com 1 toque). Estados: nenhum alimento reconhecido, item sem correspondência na base (bloqueia até resolver), foto não é comida.
5. **Calorias e macros (estimativa)** — totais calculados pelo motor **antes** de confirmar, com faixa (mín–máx) proporcional à incerteza e selo "calculado pela base de alimentos". Recalcula ao vivo.
6. **Confirmar** — resumo + impacto no dia ("restam X g de proteína"). Estados: salvando, salvo offline (na fila), erro com nova tentativa idempotente.
7. **Histórico do dia/semana** — lista de registros com editar/excluir; miniatura da foto via signed URL quando guardada; excluir foto separadamente.

### 7.2 Laudos e condições físicas
1. **Condições** — ativas, encerradas, pendentes de confirmação; badges "Confirmado por você" / "Validado por profissional".
2. **Importar documento** — consentimento de dado sensível; tipos aceitos e tamanho máximo visíveis; câmera (multipágina) ou arquivo. Estados: arquivo grande, tipo inválido, HEIC convertido.
3. **Lendo documento** — progresso; ilegível → "não consegui ler; digite as informações"; timeout.
4. **O que encontramos** — cada campo com trecho citado e página ("p. 2: '…evitar agachamento profundo…'"), confiança e "não determinado". Aviso fixo: "Leitura automática, não é diagnóstico."
5. **Revisar restrições** — cada restrição como cartão com aceitar / editar / descartar; nenhuma vai para o treino sem aceite individual. Data do evento, recomendações escritas e status editáveis.
6. **Confirmar** — resumo final + "o que muda no seu treino" (exercícios que serão bloqueados/terão cautela, calculado pelo motor).
7. **Detalhe da condição** — editar, encerrar ("liberado"), marcar validação profissional (com nome/registro opcional), ver documento (signed URL), histórico de alterações.
8. **Sugestão do Coach** — quando o chat propõe uma condição, ela entra como **pendente** e exige aceite nesta tela.

### 7.3 Exames de imagem (raio-X) — só se aprovado como feature nova
1. **Central de exames** — lista por data/região; filtro "com laudo / sem laudo".
2. **Adicionar exame** — anexar imagem(ns) + metadados manuais (data, modalidade, região, lado, local). Sem interpretação automática da imagem.
3. **Visualizador** — zoom/pan, rotação, brilho/contraste local; aviso permanente "imagem anexada, sem interpretação automática".
4. **Associar laudo** — escolher laudo existente ou importar; restrições continuam vindo apenas do fluxo 7.2.
5. **Estados** — sem laudo associado ("o app não tira conclusões de imagens"), arquivo DICOM não suportado, exclusão.

### 7.4 Bioimpedância
1. **Nova avaliação** — foto/PDF do relatório ou manual; consentimento; escolher aparelho (catálogo + "outro").
2. **Lendo relatório** — progresso, timeout, ilegível → manual.
3. **Revisar métricas** — **data da avaliação obrigatória**; cada campo com unidade, confiança e marca "lido do relatório"/"digitado"; alerta de faixa improvável; explicação "músculo esquelético ≠ massa magra"; campos segmentares opcionais.
4. **Duplicata** — "já existe avaliação em DD/MM neste aparelho: substituir / manter as duas / cancelar".
5. **Confirmar** — resumo + "o que será recalculado" (metas nutricionais, estado corporal) com opção de não recalcular agora.
6. **Histórico** — lista com editar/excluir e arquivo original.
7. **Comparar** — escolher duas datas; deltas calculados pelo motor; aviso quando aparelho ou condições diferem ("comparação menos confiável").

---

## 8. Prioridades sugeridas (resumo)

- **P1**: gate de UI para condições criadas pelo Coach; data obrigatória na bioimpedância; conflação massa magra × músculo; totais e preparo visíveis antes de confirmar refeição; consentimento para envio de dados de saúde a IA; QA de câmera/permissão no APK; aviso de "não é diagnóstico" para imagens de exame.
- **P2**: citação/confiança na extração de laudo; validação de faixa e dedup na bioimpedância; histórico/edição/exclusão de refeições, condições e avaliações; limite/allowlist nos buckets; validação de MIME/tamanho no cliente e servidor; retenção e exclusão de fotos/documentos.
- **P3**: escape do filtro de busca de alimentos; remover/unificar `log-meal`; renomear `ai_extracted_text`.
