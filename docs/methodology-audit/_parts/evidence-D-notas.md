# Evidências D — cardio/condicionamento, filosofia do natural, mitos e segurança

Fonte: transcrições (legendas automáticas PT-BR) do YouTube @jaymedelamadrid. Legenda automática, não transcrição oficial — citações reproduzidas como aparecem. Nenhuma afirmação de 100% de fidelidade.

## Contagem
- Ensinamentos registrados: 24 (EV-D-01 … EV-D-24).
- Por classe: **JAYME_EXPLICIT 21**, **JAYME_CONTEXTUAL 2** (EV-D-08 e EV-D-24, ambos no contexto de cutting/prep), **JAYME_INFERRED 0**, **CONFLICTING 0**.
- Por domínio: cardio 8, filosofia 10, mito 4, segurança 2.
- Confiança: alta 18, média 6, baixa 0.

## Os 5 pontos mais importantes
1. **A premissa central do natural está farta e explícita nos vídeos** (EV-D-09 a EV-D-12, EV-D-14, EV-D-16, EV-D-17): natural depende quase só do treino para a síntese proteica (24-72h, ~48h) → frequência 2-3x/semana por grupo, volume MODERADO distribuído (4-10 séries/sessão) limitado pela recuperação, sobrecarga progressiva obrigatória (técnica → carga → repetições) e supercompensação no descanso. "Treino é catabolismo, descanso é anabolismo."
2. **A frase da landing page tem fonte.** "Se o seu treino melhora, o seu físico melhora" é dita literalmente em iBcJwbjjgbw ~[00:15] (EV-D-13). Isso resolve o "sem fonte" de **AI-07/A6**: a citação é real e rastreável — basta registrar o vídeo em `EDN_SOURCE_REGISTRY`.
3. **O "problema de copiar o hormonizado" é tese recorrente e explícita** (EV-D-04, EV-D-12, EV-D-21, EV-D-23): copiar bro split, volume alto, cardio agressivo e progressão rápida do hormonizado é o que quebra o natural (inclusive no eixo hormonal e em lesão de tendão/ligamento). Dá respaldo direto à identidade/compliance do app (EDN_ENGINEERING) e ao motivo de a metodologia precisar diferenciar natural x hormonizado.
4. **Cardio EXISTE na fala do Jayme, mas só qualitativo — nunca parametrizado.** Ele trata cardio como: NEAT/passos primeiro, cardio depois (EV-D-01, EV-D-08); sem dose ótima, constância acima de número (EV-D-02); não emendar cardio longo/intenso após a musculação porque o natural é mais sensível ao catabolismo (EV-D-03); HIIT não é o ponto, déficit calórico é (EV-D-05); perda de gordura é saldo semanal, não diário (EV-D-07). **Nenhum número** (80/20, 3×30, +10%/sem, deload 60%, zonas de FC, FCmáx, heavy>8.000 kg, long≥12 km) aparece.
5. **Mitos desmentidos** (EV-D-19 a EV-D-22) batem com os motores de treino: "mais não é melhor, melhor é melhor"; hipertrofia de 6 a 30 reps perto da falha; natural não prejudica testosterona; dá para crescer sem anabolizante. O app até aplica partes disso, mas com defaults achatados (RIR 2 para todos, faixas de reps pela IA).

## Regras NUMÉRICAS do app sem nenhum respaldo nos vídeos (importante)
- **Toda a parametrização de cardio** (`cardio-plan-engine`, `cardio-autopilot`, `cardio-progression-engine`): 80/20, "hipertrofia ⇒ ≤3×30 min", +10%/semana, deload 60%, `heavy > 8.000 kg`, `long ≥ 12 km`, zonas Karvonen, FCmáx. **Sem evidência nos vídeos** → confirma **CA-28**: é EDN_ENGINEERING (ou, no máximo, SCIENTIFIC_COMPLEMENT), não "número do Jayme". A meta fixa de 20 km para todos (athlete-context:418) também não tem respaldo — e contraria o "NEAT por passos, ajustado ao indivíduo" (EV-D-01/06/08).
- **Deload −40% séries e −12% carga para todos** (`create_deload`): os vídeos não dão fórmula de deload; permanece sem fonte primária (continua JAYME_INFERRED pela secundária / CONFLICTING no doc 14).
- **MRV ~22, faixa 12–18, MEV ~8 séries/semana** ("PROTOCOLO EDN" nos prompts): o conceito de "volume só até a recuperação" é explícito (EV-D-11), mas os landmarks numéricos não — são referência de literatura, não do Jayme (AI-02).
- **Proteína 1,8–2,4 / déficit 300–500 / ganho 1–2 kg/mês**: fora do meu tema (nutrição), mas idem — não aparecem nos vídeos deste recorte.

## Divergências em que o app contraria/ignora o que o Jayme ensina
- **EV-D-16/TR-15:** progressão por repetições na mesma carga é progresso para o Jayme; o app trata como estagnação ("platô 7 semanas") e manda trocar o exercício. Contradição direta.
- **EV-D-10/TR-16:** Jayme = 2-3x/semana por grupo; o fallback de iniciante (3 dias) entrega 1x/semana.
- **EV-D-03/CA-05/CA-07:** "não emendar cardio intenso após musculação" — o app detecta interferência só no passado e no calendário escrito por LLM, sem bloquear.
- **EV-D-01/CA-28:** fat loss começa por NEAT/passos ajustável; o app prescreve km/sessões por motor e meta fixa de 20 km.
- **EV-D-14/A2:** recuperação como condição do crescimento; o Coach IA não consulta o recovery-engine.

## O que não deu para achar no meu tema
- Nenhuma prescrição numérica de cardio (duração, zonas, modalidade, frequência) — coerente com CA-28.
- Nenhuma fórmula de deload nos vídeos deste recorte.
- Curso do Drive e Instagram inacessíveis (não inventado).
- LISS x HIIT estruturado: só a menção de passagem a HIIT (EV-D-05), sem comparação/prescrição.
