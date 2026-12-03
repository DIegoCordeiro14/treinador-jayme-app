# 24 — Fase 2: sinais de fadiga antes × depois

Fonte: cenário sintético de demonstração (rode com --in para os dados reais). "Gravado" = `activity_fatigue_signals`; "Antes" = motor legado reexecutado (`kind:'running'` para tudo, meia-vida 36 h); "Depois" = perfil sp-1 por modalidade, RPE como intensidade quando há, meia-vida do perfil, regra BLOCO 15 (confiança).

| user | data | gravado L/U/C | antes L/U/C | depois L/U/core/grip/C | modalidades (5 d) | confiança |
|---|---|---|---|---|---|---|
| u1 | 2026-11-10 | 0/0/0 | 62/4/22 | 84/69/73/42/90 | Bicicleta/Natação | high |
| u1 | 2026-11-11 | 0/0/0 | 76/6/27 | 100/100/100/100/100 | Bicicleta/Natação/Luta | high |
| u1 | 2026-11-12 | 0/0/0 | 72/5/25 | 100/97/94/79/100 | Bicicleta/Natação/Luta/Outro | medium |
| u1 | 2026-11-13 | 0/0/0 | 62/5/22 | 100/77/93/51/100 | Bicicleta/Natação/Luta/Outro/Corrida | medium |
| u1 | 2026-11-14 | 0/0/0 | 35/3/12 | 76/45/57/32/69 | Natação/Luta/Outro/Corrida | medium |

## Leitura

- Decisão "reduzir perna" (≥ 55 com intensidade conhecida) muda em **4** de 5 registros.
- Fadiga de superiores sobe com o perfil real em **5** registros (bike/elíptico/natação/luta deixam de ser "corrida").
- Confiança baixa (só duração) em **0** registros: nenhuma redução automática (BLOCO 15).

Nada foi gravado no banco: recomputação local sobre leitura somente.
