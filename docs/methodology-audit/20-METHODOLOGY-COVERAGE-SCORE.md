# 20 — Score de fidelidade metodológica

**Auditoria do Coach EDN · metodologia Jayme De Lamadrid / Escola dos Naturais.**
Primeira execução: medição e proposta. **Nada foi alterado no app.**

Este documento separa **duas perguntas que o app costuma confundir**:

1. **Cobertura** — quantos requisitos do método existem de alguma forma no app? (o tema está lá?)
2. **Fidelidade** — dos que existem, quantos realmente seguem o que o Jayme ensina? (está lá do jeito certo?)

Um requisito pode ter cobertura alta e fidelidade zero: o cardio, por exemplo, está quase todo
"coberto" (há motores para tudo) mas **nenhum número vem do Jayme**. Por isso os dois indicadores
andam separados, cada um com seu denominador. **Não há nota máxima para requisito sem evidência:**
um número só é `implementado-validado` quando existe E tem respaldo rastreável.

---

## 1. Os dois indicadores (com denominador)

### Cobertura — o tema existe no app?

Conta como "coberto" todo requisito que o app tenta atender (validado + parcial + incorreto).
Ausente e não verificável ficam de fora.

| | Requisitos | % de 206 |
|---|---|---|
| Com alguma implementação (validado+parcial+incorreto) | **148** | **71,8%** |
| Ausentes | 50 | 24,3% |
| Não verificáveis | 8 | 3,9% |
| **Total avaliado** | **206** | 100% |

> Cobertura ≈ **72%**. A maior parte do método está *endereçada* — o app não é uma casca.

### Fidelidade — está do jeito do Jayme?

Conta como fiel só o requisito `implementado-validado` (existe e segue o método). O denominador
honesto exclui os 8 não verificáveis.

| | Requisitos | Denominador |
|---|---|---|
| Fiéis (implementado-validado) | **20** | — |
| sobre os verificáveis (206 − 8) | | **20/198 = 10,1%** |
| sobre todos os requisitos | | 20/206 = 9,7% |

> Fidelidade ≈ **10%**. Dos 148 requisitos cobertos, **73 são parciais e 55 estão incorretos** —
> ou seja, a maioria do que existe diverge do método em maior ou menor grau.

**Técnicas de execução: fidelidade 0 de 9.** Drop set, rest-pause, bi-set, parciais, isometria etc.
existem só como **texto/rótulo**; nenhuma tem contrato de dados ou motor que as execute
(TR-30, RS-08; `04-EXECUTION-TECHNIQUES-AUDIT.md`).

---

## 2. Status por frente (números oficiais)

Padrão de cada célula: **validado / parcial / incorreto / ausente / não-verificável**.

| Frente | Requisitos | Validado | Parcial | Incorreto | Ausente | Não verif. |
|---|---:|---:|---:|---:|---:|---:|
| Treino | 45 | 2 | 15 | 14 | 11 | 3 |
| Descanso | 23 | 2 | 8 | 5 | 6 | 2 |
| Nutrição | 44 | 11 | 15 | 9 | 8 | 1 |
| Cardio | 31 | 3 | 11 | 9 | 7 | 1 |
| Integração | 63 | 2 | 24 | 18 | 18 | 1 |
| **Total** | **206** | **20** | **73** | **55** | **50** | **8** |

Leitura: nutrição é a frente de **maior fidelidade** (11 validados — os conceitos de superávit,
bulking/cutting e teto de proteína batem); integração é a de **menor** (2 validados em 63 — os
módulos existem mas não conversam).

---

## 3. Origem dos requisitos — o que é Jayme e o que é engenharia

Toda regra numérica foi classificada pela origem. A distribuição das 162 lacunas por
`fonte_metodologica` mostra o tamanho do problema de proveniência:

| Origem | Peso nas lacunas | O que significa |
|---|---|---|
| `EDN_ENGINEERING` | ~96 (maioria) | número/decisão de engenharia, **sem** aula do Jayme por trás |
| `SCIENTIFIC_COMPLEMENT` | dezenas | literatura esportiva (a confirmar), não o curso |
| `JAYME_INFERRED` | várias | só na fonte secundária (skill-resumo), **não** confirmado no curso/vídeo |
| `JAYME_EXPLICIT` | minoria | dito literalmente pelo Jayme (curso/vídeo) |
| `UNVERIFIED` / `CONFLICTING` | poucas | sem fonte ou com fontes que se contradizem |

Classes de evidência (das 137 evidências em `02-JAYME-EVIDENCE-MATRIX.csv`): **123 explícitas**,
12 contextuais, 2 inferidas. Status app × ensinamento: **15 conferem · 9 parciais · 62 divergem ·
31 ausentes**.

---

## 4. Fidelidade por tema (qualitativa)

Os denominadores numéricos acima são **por frente** (números oficiais). O método, porém, se
organiza por **tema**. Abaixo, o requisito representativo de cada tema, seu status e a origem da
regra que o app usa hoje. `JE` = JAYME_EXPLICIT, `JC` = JAYME_CONTEXTUAL, `JI` = JAYME_INFERRED,
`ENG` = EDN_ENGINEERING, `SCI` = SCIENTIFIC_COMPLEMENT.

| Tema | Requisito do método | Status no app | Origem | Evidência |
|---|---|---|---|---|
| **Princípios** | "Se o treino melhora, o físico melhora"; natural ≠ hormonizado; mais não é melhor | parcial | JE | EV-D-13, EV-D-19..22 |
| **Princípios** | Volume é a 1ª decisão; divisão é consequência | parcial | JE | EV-A-01, EV-A-20 |
| **Volume** | 10–20 séries/grupo/semana (10 inic → 20 avç), só séries de trabalho | incorreto | JE | EV-A-02, curso *Volume* |
| **Volume** | Landmarks MEV 8 / MAV 12–18 / **MRV 22** | incorreto | **ENG** (22 sem fonte) | TR-08/11/25 |
| **Intensidade** | RIR/RPE por **fase** (acúmulo 2 → intens. 1 → pico 0) | parcial | JE | EV-B, curso *Periodização* |
| **Intensidade** | RIR 2 fixo para todos (inclusive iniciante/isolado) | incorreto | **ENG** | TR-04/05 |
| **Seleção de exercícios** | Padrões de movimento; composto antes de isolado; rotacionar só isoladores | parcial | JE | EV-A-18/19, curso *Escolha* |
| **Seleção** | Substituto preserva função e respeita equipamento/restrição | incorreto | ENG | t04 (5/7 falham), TR-02 |
| **Técnicas** | Drop set/rest-pause/bi-set/parciais/isometria: 1 por grupo/sessão | **ausente** | JE anunciado, ENG vazio | TR-30, RS-08 (0 de 9) |
| **Execução** | `sets` = só séries de trabalho; aquecimento/feeder à parte | incorreto | JI + ENG | TR-01/06 (t02 falha) |
| **Execução** | Aquecimento 3–4 séries, escada 50/70/80/90% (não contam volume) | parcial | JE | curso *Ordem* |
| **Descanso** | Auto-sugerido, guiado por recuperação/FC; densidade é última opção | parcial | JE | EV-B-19/20/21 |
| **Descanso** | Mesmo tempo para top e back-off; sem FC/percepção/zona de reps | incorreto | ENG | RS-01/02/06/07 (rest C2b/C6/C7) |
| **Progressão** | Dupla progressão; progresso = reps/técnica/controle, não só carga | incorreto | JE | EV-B-10/11/12, TR-13/15 |
| **Progressão** | Estagnação = 2 microciclos sem progredir | parcial | JE | curso *Progressão*, TR-15 |
| **Periodização** | Microciclo ~1 sem; mesociclo 1–3 meses; manejo adaptativo | parcial | JI | TR-27 (app usa semana%5) |
| **Nutrição** | Superávit por nível +10–20/+5–10/+2,5–5%; teto proteína 2,2 g/kg; gordura 15–30% | parcial→incorreto | JE | EV-C-08, curso *Dieta* |
| **Nutrição** | Piso calórico / disponibilidade energética | **ausente** | SCI + ENG | NU-01 (sem piso) |
| **Cardio** | NEAT/passos primeiro; não emendar cardio intenso após musculação | parcial | JC (qualitativo) | EV-D-01/03/08 |
| **Cardio** | Zonas, 80/20, meta 20 km, +10%/sem, Karvonen, FCmáx | incorreto | **ENG** (nenhum nº do Jayme) | CA-28, EV-D (todos) |

---

## 5. Números do app SEM respaldo no curso (engenharia pura)

Lista explícita, para registro no `source-registry`. **Nenhum destes é do Jayme.**

**Treino / execução**
- `MRV 22` séries/grupo/semana e faixa `MAV 12–18` — o curso fixa teto **20** (avançado); o 22 e os
  limiares intermediários não têm fonte (TR-08/11/25).
- `RIR 2` universal e `RIR 3–4` para iniciante — o curso dá RIR por **fase**, não fixo (TR-04/05).
- Incremento de carga fixo (kg ou %) — o curso **não prescreve** incremento numérico (TR-13/14).
- Janela fixa de **90 dias / 12,86 semanas** para diluir volume — engenharia (TR-07).
- `recoveryCapacity 0.6 / fatigue 0.4`, feeder `68–82%`, escada de aquecimento fixa (TR-12/28).

**Descanso**
- Incrementos do `adaptive-rest-engine` (RS-24); tempos em segundos por tipo de série — o curso
  defende o **auto-sugerido**, sem tabela de tempos.

**Nutrição**
- Carboidrato travado em **40–50%** — o curso trata carbo como **sobra** (NU-11).
- Gordura fixa em **25%** — o curso dá faixa **15–30%** (não um valor fixo).
- Proteína **2,4 g/kg** na definição — **acima** do teto oficial 2,2 g/kg (NU-10).
- Piso proteína **1,6 g/kg**, fator de atividade/NEAT, `7700 kcal/kg`, água `40 ml/kg`, fórmulas
  TMB (Katch/Mifflin), `2,8 g/kg` massa magra — engenharia/ciência, não ditos pelo Jayme.
- Percentuais exatos de superávit/déficit (`+10/+12%`, `−15/−18%`) — o **conceito** é do Jayme; os
  **valores** são engenharia.

**Cardio (toda a parametrização é engenharia)**
- `80/20`, "hipertrofia ⇒ ≤3×30 min", `+10%/semana`, deload `60%`, `heavy > 8.000 kg`,
  `long ≥ 12 km`, meta fixa de **20 km**, zonas de Karvonen, FCmáx. O Jayme tem posição
  **qualitativa** sobre cardio (NEAT primeiro; não emendar cardio intenso após musculação) e
  **nenhum número** (CA-28, EV-D-15).
- FCmáx "medida" = maior FC **média** ÷ 0,92 — invenção; distorce todas as zonas (CA-04).

**Deload**
- Os números `−10% carga (iniciante)` e `−50% volume (interm./avançado)` + gatilho de **2
  microciclos** TÊM respaldo no curso — mas o app **não separa por nível** e usa quatro caminhos
  divergentes (`−40%/−12%`, `−50%/−20%`, `−50%/0%`, `−10%`), nenhum rastreado (TR-16).

---

## 6. Ressalva de método

Não se declara fidelidade de 100% nem 0% absoluto. O Instagram e os vídeos de aula do curso não
foram lidos; as legendas do YouTube são automáticas. Onde a fonte não existe, está dito "sem
evidência" — nada foi inventado. O denominador de fidelidade (198) exclui os 8 requisitos não
verificáveis justamente para não punir o app pelo que não deu para medir.
