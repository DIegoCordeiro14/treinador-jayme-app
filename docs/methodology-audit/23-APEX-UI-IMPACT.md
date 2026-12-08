# 23 — Impacto das correções na interface (APEX V14)

**Auditoria do Coach EDN.** Lista **só** as mudanças de interface que as correções metodológicas
exigem, amarrando ao redesign **APEX V14** (`docs/apex-v14`). Não é um novo design; é o recorte das
telas que mudam porque o motor por baixo mudou.

Regra que atravessa o documento:

> **Não expor complexidade técnica ao atleta.** Ele não vê "regex", "MRV", "TDEE divergente" nem
> "event-bus". Vê uma explicação em PT-BR do que o Coach fez e por quê. E, em muitos casos, **não
> precisa de UI nova** — a correção é 100% de motor.

O APEX V14 já previu os fluxos críticos certos (ver `00-EXECUTIVE-SUMMARY.md` e `04-UX-UI-AUDIT.md`
daquele conjunto): **portão de confirmação do Coach**, refeição por foto com estimativa antes de
confirmar, bioimpedância com data/campos incertos, fila offline visível, player que não sai do app.
Este documento mostra onde cada correção **encaixa** nesses fluxos.

---

## 1. Portão de confirmação / explicação das ações do Coach

**Correção que exige:** SF-01, PR-05, NU-02, AI-08b (Coach aplica/garante sem confirmar; ações não
idempotentes).

**UI:** o APEX V14 **já tem** o portão de confirmação do Coach (achado P0 do V14: "o Coach aplica 25
tipos de ação sem confirmação"). O que muda:
- cada ação proposta mostra **o que será feito**, em linguagem simples ("vou trocar leg press por
  agachamento") e um botão **Confirmar / Agora não**;
- ação já aplicada aparece como **aplicada** (idempotência visível) — tocar de novo não repete;
- quando o motor de segurança **bloqueia** a ação, o portão mostra **por que** e oferece a
  alternativa segura, em vez de aplicar.

**Novo? Não — ajuste do portão já desenhado.**

---

## 2. Condições e restrições ativas, e por que algo foi bloqueado

**Correção que exige:** SF-01/02/03/06, CA-01/02, SF-05 (restrição não trava nada).

**UI (precisa de trecho novo):**
- um bloco **"Condições ativas"** visível (ex.: "Joelho — em reabilitação"), com estado
  **confirmada / pendente** (SF-04: pendente não restringe e aparece como pendente);
- quando um exercício ou cardio é **bloqueado/adaptado**, uma linha curta: *"Corrida trocada por
  bike esta semana — joelho em reabilitação"*. O atleta entende a troca sem ver o motor;
- no cardio, quando a modalidade muda por segurança (CA-02), mostrar a modalidade segura e que os
  **minutos/zona foram preservados** — não um "erro".

**Novo? Sim, um trecho enxuto** — encaixa na tela de treino/cardio e no portão do Coach.

---

## 3. Distinção visual "medido × estimado"

**Correção que exige:** CA-04 (FCmáx estimada mostrada como medida), e por extensão peso/recuperação
sem fonte (PR-05b, IN-04/05).

**UI (precisa de marcação nova, leve):**
- todo número derivado ganha um selo discreto **"estimado"** vs **"medido"** (ex.: FCmáx 190
  *estimada pela idade* × 188 *medida no teste*);
- zonas de FC só aparecem como **"medidas"** quando há pico/teste real; senão, "estimadas";
- recuperação/peso sem dado recente mostram **confiança baixa** ou "idade do dado desconhecida"
  (hoje um dado de 3 semanas vira "excellent" — SF-04c).

**Novo? Sim — um selo/rótulo**, reaproveitável em FCmáx, peso, recuperação e bioimpedância. Casa com
o fluxo de bioimpedância do V14 (data + campos incertos).

---

## 4. Aviso de piso calórico

**Correção que exige:** NU-01 (meta abaixo da TMB sem alerta).

**UI (aviso novo, pontual):**
- quando a meta bate no **piso** (TMB / piso por sexo-massa magra), mostrar: *"Essa é a meta mínima
  segura para o seu corte — não dá para ir abaixo sem risco de perder músculo."* Sem jargão, sem
  número clínico assustador;
- o slider/opção de "corte mais agressivo" **para** no piso, não deixa descer.

**Novo? Sim, um aviso** — encaixa na tela de metas de nutrição. Nada de prometer resultado; só o
limite de segurança.

---

## 5. Explicação integrada da prescrição (o porquê)

**Correção que exige:** fidelidade + integração (volume 10–20, proteína ≤2,2, deload por nível,
reavaliação por evento) — Ondas P1/P2.

**UI (encaixa na explicação que o V14 já prevê):**
- cada prescrição traz, sob demanda, **o porquê**: "12 séries de peito porque você é intermediário e
  respondeu bem"; "déficit menor esta semana porque sua recuperação caiu";
- quando um evento reavalia o plano (mudou o treino → mexeu no cardio), uma nota curta explica o
  encadeamento, **nomeando os módulos afetados em linguagem do atleta** ("ajustei seu cardio porque
  você aumentou o volume de pernas");
- a origem fica honesta: o que é referência de engenharia não se veste de "regra do Jayme".

**Novo? Não — é conteúdo dentro da explicação já desenhada no V14**; muda o texto, não a tela.

---

## 6. Onde NÃO precisa de UI nova (correção é só de motor)

| Correção | Por que não muda a tela |
|---|---|
| Vocabulário de condição inglês/status (CA-01, SF-06) | interno; o atleta já vê a condição em PT |
| Portão de segurança único (SF-05) | unificação de código; a tela só passa a bloquear certo |
| Contagem de volume só com séries de trabalho (TR-01) | a tela de execução já existe; muda o **número** exibido, não o layout |
| TDEE/entrada única de nutrição (NU-02) | o atleta vê **uma** meta coerente — some a divergência, não aparece tela |
| Idempotência (PR-05) | some o bug de aplicar duas vezes; a UI já mostra "aplicado" |
| Volume/RIR/deload fiéis ao curso (TR-08/11/04/16) | mudam os números calculados; a UI de treino é a mesma |
| Reavaliação por event-bus (TC-31) | back-end; o efeito visível é a explicação do item 5 |

---

## Resumo

| Precisa de UI nova? | Itens |
|---|---|
| **Sim (trecho/selo/aviso novo)** | condições ativas e motivo do bloqueio (2); selo medido×estimado (3); aviso de piso (4) |
| **Ajuste de fluxo já desenhado no V14** | portão do Coach (1); explicação integrada (5) |
| **Não — só motor** | vocabulário, portão único, contagem de volume, entrada de nutrição, idempotência, fidelidade numérica, event-bus (6) |

Nada aqui expõe complexidade técnica ao atleta, e nada promete resultado. Os critérios de aceitação
de cada item estão em `25-ACCEPTANCE-CRITERIA.md`.
