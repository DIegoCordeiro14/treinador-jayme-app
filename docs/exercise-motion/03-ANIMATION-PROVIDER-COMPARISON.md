# 03 — Comparação de fornecedores de animação de execução (Fase 24)

> Pesquisa de mercado, somente leitura. Data de acesso de **todas** as fontes: **2026-12-08**, salvo nota.
> Nenhum código, banco ou commit foi alterado. Planilha de licença: `04-LICENSE-AUDIT.csv` (mesma pasta).
> Base do catálogo: 134 exercícios públicos (6 pares duplicados → **128 únicos**), lidos de
> `docs/apex-v14/06-EXERCISE-MEDIA-COVERAGE.csv`. Formato-alvo já decidido em
> `08-EXERCISE-MOTION-ARCHITECTURE.md`: **MP4/H.264 480p em loop, fallback WebP**.

**Câmbio usado:** PTAX venda de 2026-12-08 = **R$ 5,7726 / US$ 1** (Banco Central, API Olinda
`CotacaoDolarPeriodo`, acessado 2026-12-08). Arredondo para **R$ 5,77**. Preços em EUR não apareceram.

**Como ler "cobertura estimada":** é uma estimativa por família de exercício, feita cruzando os
nomes dos 134 com o tamanho e a amostra de cada catálogo. Nenhum fornecedor foi testado
exercício a exercício. Antes de comprar, o passo obrigatório é pedir a lista completa (JSON/CSV)
e casar com os 128 únicos — isso vale para qualquer cenário abaixo.

---

## 1. Resumo em uma página

| # | Fornecedor | Tipo | Licença comercial no app | CDN própria | Offline | Atribuição | Custo p/ 134 (R$) | Cobertura est. | Risco |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **ExerciseDB (AscendAPI / RapidAPI)** | API hospedada, GIF 180p (free) / HD (V2) | Sim, só enquanto assina | **Não** (proibido armazenar) | **Não** | não exigida | US$ 0–30,99/mês ≈ R$ 0–179/mês (plano antigo); V2 não verificado | 90–95 % | **Alto** p/ nosso requisito |
| 2 | **wger** | Open source, 982 exerc., 402 imagens (2 quadros PNG), 178 vídeos reais | Sim (CC-BY-SA 3/4, CC0, CC-BY por item) | Sim | Sim | **Sim** (CC-BY/BY-SA) | R$ 0 + mão de obra | imagens 40–50 %, vídeo ≈ 20 % | Médio (share-alike, qualidade) |
| 3 | **free-exercise-db (yuhonas)** | Open, 800+ exerc., 2 fotos JPG por exercício | Sim (Unlicense) | Sim | Sim | não | R$ 0 | 70–80 % (nomes), mas **não é animação** | Médio (origem das fotos não documentada) |
| 4 | **Everkinetic** | Open, ≈290 exerc., 2 quadros PNG 960×960 (início/fim), músculos | Sim (CC-BY-SA 4.0) | Sim | Sim | **Sim** + share-alike | R$ 0 + mão de obra | 60–65 % | Médio (share-alike; projeto parado desde 2026-01) |
| 5 | **GymVisual** | Loja por item: 6.558 GIFs, 9.941 vídeos, 6.698 ilustrações, músculo em vermelho | Sim, perpétua, inclui apps Android/iOS | Sim (arquivo comprado) | Sim | não exigida | GIF: ≈ R$ 580; vídeo: ≈ R$ 4.640 (134 × US$ 6, preço via terceiro) | 95–100 % | Baixo-médio (cláusula "white-label" e preço de vídeo não verificado na fonte) |
| 6 | **MoveKit** | Pacote one-time: 697 clipes **3D MP4 H.264**, posters, JSON/CSV, API | Sim, permanente, sem teto de receita | **Sim** (expresso) | **Sim** (expresso) | não | **R$ 999** (Complete) ou R$ 859 (Gym, 474) | 85–92 % | Médio (licenciante pessoa física na Bulgária; sem figura feminina) |
| 7 | **RepDB** | Pacote one-time: 728 exerc., WebP 960px transparente em loop, heatmap muscular, EN/DE/ES/FR | Sim (pago, sem atribuição) | Sim | Sim | Pago: não; free: sim | US$ 499 ≈ **R$ 2.880** (+US$ 99 feminino) | 80–85 % | Baixo-médio (ilustração 2D "crossfade", não biomecânica contínua) |
| 8 | **Muscle & Motion** | Licença B2B anual, vídeo via Vimeo (embed/deep link) | Sim, anual por projeto | **Não** (embed Vimeo) | **Não** | Marca M&M no vídeo | não publicado (contato sales) | 90 %+ | Alto p/ requisito offline |
| 9 | **MuscleWiki API** | API hospedada, vídeo real frontal/lateral M/F | Sim (apps fitness) | **Não** (vídeo só cache transitório) | **Não** | Sim (ToS) | não publicado (dashboard) | 85–90 % | Alto p/ requisito offline |
| 10 | **WorkoutLabs** | Ilustração 2D, 680 exerc.; animação como add-on; API | Sim, contrato escrito | Depende do contrato | não informado | não informado | US$ 1.200/ano ≈ R$ 6.930 ou US$ 3.500+ perpétuo ≈ R$ 20.200+ (biblioteca); animação extra | 75–85 % | Médio (preço alto, animação não é o padrão) |
| 11 | **ExRx API** | API JSON, plano Premium com vídeos | Sim, "mensalidade" | não informado | não informado | Economy: botão p/ exrx.net | não publicado | 85–90 % | Médio-alto (termos de armazenamento não encontrados) |
| 12 | **Produção própria 3D (Blender + animador)** | Clipes sob encomenda | Nossa | Sim | Sim | não | US$ 40–100/clipe → **R$ 31 mil – 77 mil** p/ 134 | 100 % por definição | Médio (prazo, revisão biomecânica) |
| 13 | **Geração por IA (texto→vídeo)** | — | depende do provedor | — | — | — | baixo | — | **Alto** (precisão biomecânica) |
| — | RepDB "existe?" | **Sim, existe** (repdb.co; GitHub `sergei-argutin/exercise-dataset`, 183 estrelas, último push 2026-11-27) | | | | | | | |
| — | Lyfta, Strength Level, Fitbod, Hevy, Strong | Apps concorrentes — **não licenciam** mídia (Strength Level diz expressamente que suas ilustrações GymVisual são só para o próprio site) | | | | | | | benchmark de UX apenas |

---

## 2. Critérios detalhados por fornecedor

Legenda das famílias (exercícios do catálogo): **Supino** (reto/incl./decl. × barra/halteres/máquina, 9) ·
**Peito isolado** (crossover ×3, crucifixo, pec deck, flexão: 6) · **Puxadas** (frontal, aberta, supinada,
triângulo, máquina convergente/neutra, corda, pullover máq., barra fixa: 9) · **Remadas** (curvada, cavalinho ×2,
baixa polia/articulada, sentada máq., unilateral halter/máq.: 8) · **Desenvolvimento** (barra, halteres, Arnold,
máquina, Smith ×2: 6) · **Elevações/ombro** (lateral ×3, frontal ×2, crucifixo inverso ×2, voador inverso, face
pull, remada alta, encolhimento: 11) · **Roscas** (12) · **Tríceps** (13) · **Agachamento** (livre, Smith, búlgaro
×2, hack ×2, pendular, sumô, goblet, passada/afundo ×2: 11) · **Isolados de perna** (extensora, flexora ×3, mesa
flexora, leg press ×3, adutora/abdutora ×3, stiff ×3: 14) · **Glúteo** (hip thrust ×2, elevação pélvica ×3, coice
×3, abdução polia: 9) · **Core** (10) · **Panturrilha** (6) · **Antebraço** (5) · **Corpo inteiro/outros** (terra,
terra romeno, swing, burpee, hiperextensão, farmer: 6).

### 2.1 ExerciseDB (AscendAPI; exercisedb.dev / RapidAPI)

- **O que é:** API hospedada. V1 gratuita: "1,500 exercises with GIFs", 180p, sem chave; V2: "11,000+ exercises", "HD images, videos" (docs.ascendapi.com). Media entregue "via a global CDN".
- **Licença (Terms of Use, exercisedb.notion.site):** "Subscribers are strictly prohibited from storing any data, content, or media obtained from the ExerciseDB API" — inclusive "Locally on devices, computers, or mobile applications", "On servers, databases, or cloud storage systems"; cache só "not exceeding 1 hour"; ao encerrar a assinatura "all rights ... are immediately revoked" e o cache deve ser apagado em 24 h. Sem exigência de atribuição.
- **Preço:** listagem RapidAPI antiga: BASIC US$ 0; PRO US$ 12,99; ULTRA US$ 18,99; MEGA US$ 30,99/mês (≈ R$ 75 / 110 / 179) — limites de requisições **não verificados**. V2 Basic grátis com 2.000 req/mês, 200 exercícios, mídia com marca d'água (fonte terceira, aifitnessapi.com). Preços V2 pagos: **não verificados**.
- **Cobertura:** 90–95 % das famílias (catálogo grande, estilo GymVisual). Variantes BR (pendular, cavalinho máquina) incertas.
- **Qualidade:** GIF 2D de boa leitura, músculo não destacado no free; 180p é inferior ao alvo 480p.
- **Veredito:** **incompatível** com os requisitos de CDN própria e offline. Serve só como protótipo online.

### 2.2 wger

- **O que é:** projeto open source (AGPL-3.0, 7.380 estrelas, push 2026-12-07). API pública `wger.de/api/v2`: 982 exercícios (`exerciseinfo`), 402 imagens (`exerciseimage`, PNG 2 quadros, maioria autor "Everkinetic", licença id 1 = CC-BY-SA 3), 178 vídeos (`video`, MP4 1080p reais, autor "Goulart", licença id 2 = CC-BY-SA 4). Tabela de licenças: CC-BY-SA 3, CC-BY-SA 4, CC-BY 4, CC0, ODbL. Tem tradução PT em parte dos exercícios ("Swing com kettlebell").
- **Licença:** por item. CC-BY-SA permite uso comercial com atribuição; **share-alike** incide se adaptarmos a mídia (recortar, colorir, converter para loop) — a mídia derivada precisa ser CC-BY-SA; o código do app não é afetado por exibir imagem.
- **Cobertura:** imagens ≈ 40–50 % (mesmo acervo Everkinetic); vídeo ≈ 20 % (178 vídeos, muitos de peso corporal).
- **Qualidade:** imagens 2 quadros (início/fim) — não é animação contínua; vídeos reais sem padronização de ângulo nem músculo destacado.
- **Veredito:** fonte de **complemento gratuito** e de metadados; não fecha 100 %.

### 2.3 free-exercise-db (yuhonas)

- **O que é:** "800+" exercícios em JSON, 2 fotos JPG por exercício (`0.jpg`, `1.jpg`), hospedado em GitHub Pages; 2.236 estrelas; push 2026-12-06; licença **Unlicense** (domínio público).
- **Risco:** o README não documenta a **origem das fotos** (dataset de Ollie Jennings reestruturado). Unlicense declarado pelo redistribuidor não prova que ele tinha direito sobre as fotos. Tratar como "licença declarada, cadeia de direitos não verificada".
- **Cobertura:** 70–80 % por nome (ex.: "Barbell Hack Squat", "Barbell Hip Thrust", "Ab Roller", "Barbell Seated Calf Raise" confirmados na amostra); muitas máquinas BR ausentes.
- **Qualidade:** fotos de duas poses, estilo anos 2000; não dá para fazer loop crível.
- **Veredito:** útil só como **referência de nomes/músculos**, não como mídia do app.

### 2.4 Everkinetic

- **O que é:** ilustrações 2 quadros (início/fim) PNG 960×960 com músculos primários/secundários, ≈ 290 exercícios (contagem pela leitura de `exercises.json`), repositório `everkinetic/data`, **CC-BY-SA-4.0** (SPDX via API GitHub), 132 estrelas, **último push 2026-01-21**, README em estado "Migration". Site everkinetic.com com certificado inválido em 2026-12-08.
- **Share-alike num app comercial:** exibir a imagem original com crédito é permitido; **qualquer adaptação** (interpolar os dois quadros num loop, recolorir, cortar) gera obra derivada que **deve ser CC-BY-SA 4.0** — ou seja, teríamos de publicar nossos loops derivados sob a mesma licença, para qualquer concorrente usar. Não contamina o código, mas contamina a mídia.
- **Cobertura:** 60–65 % (amostra: Incline Dumbbell Press, Smith Machine Bench Press, Cable Crossover, Wide Grip Lat Pull Down, Seated Cable Rows, T-Bar Rows, Lateral Dumbbell Raises, Arnold Press, Seated Shoulder Press Machine, Leg Press, Hack Squat Machine, Smith Machine Squats, Leg Extensions, Lying Leg Curl Machine, Seated Leg Curl, Thigh Abductor/Adductor, Romanian Dead Lift, Preacher Curl with Machine, Triceps Pushdown with Rope, Seated/Standing Calf Raise using Machine, Seated Ab Crunch with Cable, Ab Rollout, One Legged Cable Kickback). Faltam: pec deck, face pull, voador inverso, pendular, elevação pélvica/hip thrust, prancha frontal, panturrilha no leg press, abdominal infra máquina, rotação de tronco.
- **Veredito:** o melhor **open** para quadros estáticos; insuficiente como animação e com custo de share-alike.

### 2.5 GymVisual

- **O que é:** loja por item: ilustrações, GIFs animados e vídeos 2D com músculos trabalhados em vermelho; catálogo (via comparativo MoveKit, 2026): 9.941 vídeos, 6.558 GIFs, 6.698 ilustrações. Vídeos são MOV Motion-JPEG grandes (ex.: 74 MB / 6 s) — exigem recodificação para o nosso MP4 480p (permitido: a licença restringe só uso em IA e redistribuição).
- **Licença (N-CRFL, gymvisual.com/content/9-license):** "granted in perpetuity and it is worldwide valid"; uso permitido inclui "Android or iOS mobile application (apps)" e sites; proibido "to resell or redistribute", "to assign rights to third parties", "to use in white-label deployments, custom-branded portals", "to make available on a website for download", uso em IA. Não exige atribuição. **Ponto a esclarecer por e-mail:** se o Coach EDN for distribuído como app de marca própria para um cliente (academia), a cláusula "white-label" pode ser invocada; para o app próprio, não.
- **Preço:** ilustração US$ 3 (1–9) / US$ 0,75 (≥ 10) — trecho indexado de gymvisual.com/content/6-price-rules; GIF US$ 0,90 / US$ 0,75 (≥ 10) e vídeo US$ 10 / US$ 6 (≥ 5) — **fonte terceira (MoveKit)**, não verificado na página da GymVisual (bloqueou leitura automatizada). Lote do catálogo inteiro: sob consulta.
  - 134 GIFs × US$ 0,75 = US$ 100,50 ≈ **R$ 580**.
  - 134 vídeos × US$ 6 = US$ 804 ≈ **R$ 4.640**.
- **Cobertura:** 95–100 %. É o acervo que alimenta ExerciseDB V1, Strength Level e vários datasets "gratuitos" encontrados (hasaneyldrm/exercises-dataset credita "© Gym visual").
- **Qualidade:** 2D consistente, vários ângulos por exercício, músculo destacado; biomecânica razoável (estilo cartoon). Formato de vídeo pesado para processar.
- **Veredito:** **plano B sólido**; melhor cobertura de variantes de máquina.

### 2.6 MoveKit

- **O que é:** biblioteca de **697 animações 3D em loop, MP4 H.264 "HD/30fps"** (~3,5 MB/clipe), poster PNG, metadados JSON/CSV (21–22 campos, músculos primários/secundários), API inclusa para copiar os arquivos. Músculo trabalhado em vermelho na figura (via comparativo do próprio site). Preços exibidos **em R$** (geo-preço): clipe avulso R$ 19; Starter 175 = R$ 519; Home 384 = R$ 699; **Gym 474 = R$ 859; Complete 697 = R$ 999**. CDN hospedada opcional R$ 79–779/mês (não precisamos: temos Supabase Storage/Vercel).
- **Licença (movekit.com/license):** licenciante **Hristo Bogoev, pessoa física, Bulgária**; "use in mobile and web applications"; entrega "from storage or a delivery network the Licensee controls", "also offline, from the Licensee's own app or site"; sem atribuição; proibido expor URLs brutas/download aos usuários, revender, treinar IA; "One license covers one Licensee" e "Each separately branded product sold or white-labeled to a third party requires its own license"; foro em Sófia.
- **Cobertura:** 85–92 % (pacote Gym de 474 cobre máquinas; faltas prováveis: agachamento pendular, remada cavalinho em máquina, rosca Scott máquina, abdominal infra máquina, rotação de tronco máquina, panturrilha/passada/elevação pélvica no Smith). Só figura masculina. Sem ioga/pilates (irrelevante).
- **Qualidade:** 3D, loop limpo, ângulo único por clipe (não há troca de câmera). Idioma dos metadados: inglês — nossos nomes PT-BR já existem na tabela `exercises`.
- **Sustentabilidade:** operação individual; mitigação = arquivos ficam conosco em perpetuidade ("Products already distributed to end users may keep displaying Content" mesmo após término).
- **Veredito:** **melhor custo × requisitos** (MP4 pronto para o pipeline do doc 08, CDN própria e offline expressos, R$ 999 one-time).

### 2.7 RepDB

- **O que é:** existe (repdb.co; repositório público `sergei-argutin/exercise-dataset`, criado 2026-06, push 2026-11-27). 728 exercícios; Standard US$ 499 (≈ **R$ 2.880**) com "looping transparent WebP at 960px", heatmap muscular (37 áreas), stills 1024px, EN/DE/ES/FR, SQLite; Stills US$ 299; feminino +US$ 99; custom "a partir de US$ 999". Grátis: 708 exercícios com 2 poses WebP 512px, com atribuição "Exercise data by RepDB (repdb.co)".
- **Licença:** "Shipping in commercial apps on iOS, Android, web, and desktop; bundling images into app builds"; proibido redistribuir arquivos brutos e treinar IA; pago sem atribuição; download único, "not an API or a hosted service".
- **Cobertura:** 80–85 %. Estilo ilustração 2D (clássico/flat); a animação é interpolação entre poses — menos fiel que 3D para ensinar cadência.
- **Veredito:** alternativa honesta a MoveKit se quisermos **figura feminina** e **WebP transparente** nativo; 3× o preço.

### 2.8 Muscle & Motion, MuscleWiki, ExRx, WorkoutLabs, Hyperhuman/WorkoutX/YMove

- **Muscle & Motion:** "Deep Link License" (abre no app M&M) ou "Commercial Embed License" ("a Vimeo link or embed code" por vídeo), preço anual por projeto só via sales@muscleandmotion.com. Qualidade anatômica excelente, mas **sem arquivo, sem CDN própria, sem offline**. Descartado para o requisito; útil como referência pedagógica.
- **MuscleWiki API (api.musclewiki.com/api-terms, atualizado 2026-10-08):** metadados cache 30 dias, thumbnails 24 h, vídeo "Transient caching only"; "Permanent storage or long-term caching of any media is prohibited"; crédito obrigatório nos termos do app; preços no dashboard (não públicos). **Não licencia arquivos** — descartado para offline.
- **ExRx API:** plano Economy (campos limitados + botão obrigatório para exrx.net) e Premium ("all fields including each exercise videos"), "monthly dues" sem valor público; regras de armazenamento **não encontradas**. Precisa contato (orders@exrx.net).
- **WorkoutLabs:** 680 ilustrações registradas no US Copyright Office; "from $15/illustration (annual) or $25/illustration (perpetual)"; biblioteca "from $1,200/year, or $3,500+ for perpetual"; API "from $195 setup + $50/month during development"; animações são **add-on** com preço sob consulta; "Attribution is not permission" — apps exigem contrato escrito. Caro para o que entrega.
- **Hyperhuman, WorkoutX, YMove:** APIs de vídeo real hospedado; WorkoutX "storing or serving from your own CDN is not permitted"; YMove links de 48 h; Hyperhuman cobra por clipe/mês. Não atendem CDN própria.

### 2.9 Produção própria 3D e geração por IA

- **Ferramentas:** Blender (GPL só no software; "the GPL applies only to the Blender application and not the artwork you create with it" — manual oficial), Three.js (MIT, 120 mil estrelas) para render/preview. Rig/personagem: **Mixamo** é "royalty free for personal, commercial, and non-profit projects" (helpx.adobe.com), mas **não tem** biblioteca de exercícios de musculação — serve só para personagem/rig; a animação de cada exercício tem de ser feita à mão (keyframes) ou por captura de movimento. **Ready Player Me:** avatares do criador público são CC-BY-NC-SA (não comerciais); status da empresa em 2026 incerto (relato não confirmado de aquisição/descontinuação) — **descartado**.
- **Custo de animador (fontes públicas, 2026):** pedido de orçamento real no Upwork para biblioteca de 50–100 exercícios: "realistic range" **US$ 40–100 por animação**; Upwork tabela 3D animators US$ 20–60/h; Fiverr: gigs de US$ 25–50 (fundo verde) a US$ 200–400 por entrega. Para 134 clipes: **US$ 5.360–13.400 ≈ R$ 31 mil–77 mil**, mais rig/modelo (US$ 500–2.000 ≈ R$ 2,9–11,5 mil) e revisão de um profissional de educação física (estimo 40 h). Prazo realista 8–16 semanas (5–10 clipes/semana com revisão).
- **Geração por IA (texto→vídeo/animação):** pesquisa da UC San Diego (BIGE, 2026) afirma que "most generative AI models tasked with generating movements such as squats produce results that are not consistent with the anatomical and mechanical constraints that limit real human movements". Para um app que ensina execução, erro biomecânico é falha de produto e risco jurídico. Além disso, vários fornecedores (GymVisual, MoveKit, RepDB, MuscleWiki) **proíbem** usar suas mídias para treinar/condicionar IA. **Descartado** como fonte primária; aceitável só para storyboard interno.

---

## 3. Três cenários de composição

Premissas comuns: 128 exercícios únicos (unificar os 6 pares duplicados antes de qualquer compra), pipeline do doc 08 (recodificar para MP4 480p + WebP), revisão biomecânica humana de 100 % dos clipes (checklist seção 17), mão de obra interna não precificada em R$ salvo indicação.

### Cenário A — "Licenciado 3D pronto para 100 %" (MoveKit + lacunas sob encomenda)

| Item | Custo | Prazo |
|---|---|---|
| MoveKit Complete (697 clipes MP4, licença perpétua, CDN própria e offline permitidos) | **R$ 999** one-time | compra imediata |
| Casamento catálogo 128 × 697 (JSON/CSV) e recodificação | interno, ~2 dias | semana 1 |
| Lacunas estimadas 10–20 exercícios: pedir "custom order" ao MoveKit (preço não publicado) **ou** encomendar a freelancer 3D no mesmo estilo a US$ 40–100 → 15 × US$ 70 ≈ US$ 1.050 | **≈ R$ 6.100** (teto R$ 11.500) | 3–5 semanas |
| Revisão biomecânica (profissional de educação física) 128 clipes | interno/parceiro, ~20 h | semanas 2–5 |
| **Total** | **≈ R$ 7.100 (faixa R$ 1.000–12.500)** | **4–6 semanas** |

Sem custo recorrente (não usar a CDN hospedada deles). Risco principal: licenciante individual; mitigado porque os arquivos e a licença perpétua ficam conosco. Ponto a confirmar por escrito: emissão da licença em nome da pessoa jurídica do Coach EDN e fatura para contabilidade.

### Cenário B — "Open source + produção própria das lacunas"

| Item | Custo | Prazo |
|---|---|---|
| Everkinetic + wger (CC-BY-SA) e free-exercise-db (Unlicense) como quadros estáticos; tela de créditos obrigatória | R$ 0 | semana 1 |
| Converter 2 quadros em loop = obra derivada CC-BY-SA → publicar nossos loops sob CC-BY-SA (ou **não** interpolar e manter "imagem estática") | custo de abrir mão da exclusividade | — |
| Cobertura real estimada após união: ~65 % → **45–50 exercícios** sem nada; produzir em 3D a US$ 40–100 | US$ 1.800–5.000 ≈ **R$ 10.400–28.900** | 6–10 semanas |
| Resultado visual: dois estilos (ilustração 2D antiga + 3D novo) na mesma tela | custo de UX, não monetário | — |
| **Total** | **≈ R$ 10.400–28.900** | **8–12 semanas** |

Só compensa se a tese for "zero dependência de fornecedor". Entrega pior (mistura de estilos, 2 quadros em vez de animação) por mais dinheiro que o Cenário A.

### Cenário C — "3D próprio de ponta a ponta" (Blender + animador contratado)

| Item | Custo | Prazo |
|---|---|---|
| Personagem/rig (Mixamo gratuito para uso comercial embutido, ou modelo próprio) + cenário/equipamentos 3D | US$ 500–2.000 ≈ R$ 2.900–11.500 | semanas 1–3 |
| 128 animações a US$ 40–100 (Upwork/Fiverr, volume) | US$ 5.120–12.800 ≈ **R$ 29.500–73.900** | 10–16 semanas (8–12/semana) |
| Variações extras (feminino, 2º ângulo, músculo destacado) | +30–50 % | +4 semanas |
| Revisão biomecânica 128 clipes + retrabalho (estimo 20 %) | ~40 h | contínuo |
| **Total** | **≈ R$ 32.000–85.000** (sem variações) | **12–20 semanas** |

Vantagem única: controle total (ângulos, músculo destacado, variantes BR, identidade Volt). É o caminho de **longo prazo** se o app virar produto white-label para academias (onde MoveKit e GymVisual exigiriam licença por marca).

---

## 4. Recomendação (uma) e plano B

**Recomendação: Cenário A — comprar o pacote MoveKit Complete (R$ 999) e fechar as lacunas por encomenda no mesmo estilo.**

Justificativa:
1. É o único fornecedor pago encontrado cuja licença **escreve** o que precisamos: uso em app, entrega "from storage or a delivery network the Licensee controls" e "also offline", sem atribuição, perpétua, sem teto de receita.
2. Entrega **MP4 H.264 3D em loop** — exatamente o formato principal já decidido no doc 08; só recodificar para 480p/WebP. GIF (ExerciseDB/GymVisual) exigiria conversão de pior qualidade.
3. Custo total estimado **R$ 7 mil** com prazo de 4–6 semanas, contra R$ 10–29 mil (B) e R$ 32–85 mil (C).
4. Metadados de músculo primário/secundário em JSON ajudam a validar o `muscle_group` dos 134.

Condições antes de pagar (gates humanos, não automáticos):
- Baixar a lista JSON dos 697 (ou pedir ao suporte) e casar com os 128 únicos; se a lacuna passar de **25 exercícios**, reavaliar GymVisual.
- Confirmar por e-mail: licença em nome da PJ; o Coach EDN publicado em Play Store sob a própria marca conta como "one Licensee" (sim pela leitura, mas pedir confirmação); preço e prazo de "custom order" para as lacunas.
- Guardar fatura, PDF da licença e hash dos arquivos em `docs/exercise-motion/licenses/` (fora do bundle público).

**Plano B: GymVisual por item** (134 GIFs ≈ R$ 580 ou 134 vídeos ≈ R$ 4.640, perpétuo, apps permitidos, 95–100 % de cobertura inclusive máquinas BR). Acionar se MoveKit não cobrir ≥ 80 % ou não responder sobre PJ/white-label. Esclarecer antes a cláusula "white-label deployments" e confirmar o preço de vídeo na própria loja (o valor US$ 6–10 veio de terceiro).

**Plano C (lacunas residuais em qualquer cenário):** freelancer 3D a US$ 40–100/clipe, no estilo do fornecedor escolhido, com contrato de cessão de direitos.

---

## 5. O que descartamos e por quê

| Opção | Motivo |
|---|---|
| **YouTube de terceiros (situação atual)** | Embed é permitido, mas não há licença para baixar, recortar, converter, cachear offline ou exibir fora do player; 35/134 são links de busca; 0 % offline (doc 07). |
| **Scraping de MuscleWiki, Lyfta, Fitbod, Hevy, Strong, Strength Level, GymVisual free datasets** | Nenhum licencia mídia a terceiros. MuscleWiki proíbe "downloading media, scraping, redistributing"; Strength Level: "We can't grant permission to use them in other apps"; WorkoutLabs: "Attribution is not permission". Datasets "gratuitos" no GitHub/Kaggle/Gumroad com GIFs da GymVisual (hasaneyldrm, omercotkd, omarxadel) redistribuem mídia alheia — o próprio NOTICE diz "cloning this repo is not a license". Violação de direito autoral = risco de remoção da loja e processo. |
| **ExerciseDB como fonte definitiva** | Proíbe qualquer armazenamento (dispositivo, servidor, CDN), cache ≤ 1 h, direitos revogados ao cancelar. Incompatível com offline e com o requisito de "não dependência". |
| **Muscle & Motion / MuscleWiki API / WorkoutX / YMove / Hyperhuman** | Só streaming/embed; sem arquivo, sem CDN própria, sem offline. |
| **MuscleWiki "sem licença"** | Confirmado: não vende arquivos; só API com cache transitório. Qualquer uso fora da API é infração. |
| **Everkinetic/wger como mídia principal** | 2 quadros estáticos; share-alike obrigaria a abrir nossos loops derivados; projeto Everkinetic sem commit desde 2026-01; cobertura ~65 %. |
| **free-exercise-db como mídia** | Fotos antigas em 2 poses, origem não documentada apesar do Unlicense. |
| **Ready Player Me** | Avatares públicos CC-BY-NC-SA; situação da empresa incerta em 2026. |
| **Geração por IA** | Precisão biomecânica não garantida (pesquisa UCSD 2026); fornecedores proíbem usar suas mídias como base; responsabilidade por ensinar execução errada. |
| **GIF como formato de entrega** | Já descartado no doc 08 (10× maior, sem controle de velocidade). Fontes em GIF exigem recodificação com perda. |
| **Lottie/SVG animado** | Nenhum fornecedor encontrado vende biblioteca de musculação em Lottie; Everkinetic hoje entrega PNG, não SVG. Produção vetorial própria custaria como o Cenário C sem a vantagem do 3D. |

---

## 6. Incertezas que exigem contato comercial

1. **MoveKit:** lista completa dos 697 para casar com 128; licença em nome de PJ; preço/prazo de custom order; se "one Licensee" cobre web + Android do mesmo produto (leitura: sim); garantia de continuidade dos downloads (temos que arquivar tudo na compra).
2. **GymVisual:** preço real de GIF e vídeo no site (bloqueou leitura automatizada; valores vieram de terceiro); alcance da cláusula "white-label deployments"; desconto de lote.
3. **ExerciseDB V2:** preços e limites atuais no RapidAPI (não lidos); irrelevante se mantivermos o requisito offline.
4. **ExRx Premium:** valor da mensalidade e regras de armazenamento de vídeo.
5. **Muscle & Motion:** preço anual por projeto (só para saber o custo de oportunidade).
6. **RepDB:** país/empresa do licenciante; se WebP 960px animado atinge cadência aceitável (pedir o preview CC-BY-NC de 261 MB antes).

Fontes completas, com URL e data, em `04-LICENSE-AUDIT.csv`.
