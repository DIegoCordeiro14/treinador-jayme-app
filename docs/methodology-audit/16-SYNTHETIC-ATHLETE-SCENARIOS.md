# 16 — Perfis sintéticos de atleta usados nos testes

**Auditoria do Coach EDN.** Os testes das frentes (`scripts/methodology-audit/**`) chamam os motores
**reais** com **atletas sintéticos** — perfis inventados para a auditoria, sem banco e sem rede
(`npx tsx`). Não são usuários reais; servem para forçar cada motor a decidir e ver se a decisão bate
com o método. Cada FAIL é uma lacuna real do código, não um erro de execução.

Abaixo, cada perfil, onde ele aparece e **o que revelou**.

---

## 1. Iniciante sem histórico

- **Onde:** treino fixture A ("Iniciante hipertrofia 3 dias, sem histórico"); fallback 3 dias (t04);
  cardio S5 ("sedentário, sem histórico, emagrecimento").
- **Revelou:**
  - recebe **alvo de volume por músculo** mesmo sem nenhum histórico (t01 A/E FAIL);
  - o fallback de 3 dias **não** garante 2×/semana por grupo — entrega frequência 1 em grupos
    grandes (t04 FAIL; contraria EV-D-10);
  - o cardio **inventa uma base de km** e prescreve longão de corrida e metas de 11/12/13 km a um
    sedentário; pace exigido **5:27/km** (impossível para iniciante) (TC-05/06/07).

## 2. Intermediário com histórico

- **Onde:** treino fixture B (4 dias, 8 semanas de histórico) e D (2 dias/semana).
- **Revelou:**
  - o bloco enviado à IA **afirma desequilíbrio/padrões ausentes sem plano** (`plannedForVolume=[]`)
    (t01 B/D FAIL);
  - o **volume histórico inclui aquecimento/feeder** (infla o volume) (t01 FAIL; TR-01/06);
  - o volume é **diluído por janela fixa de 90 dias** mesmo com poucas semanas de histórico (TR-07).

## 3. Avançado com prioridade declarada

- **Onde:** treino fixture C (5 dias, prioridade peito).
- **Revelou:**
  - a **prioridade declarada não vira volume/frequência efetivos** no plano determinístico (t01 C
    FAIL);
  - "Top Set + Back-off" é **prometido** ao avançado, mas a prescrição de carga sai **sem back-off**,
    e o nº de séries da prescrição ≠ nº de linhas na execução (t02 FAIL).

## 4. Corte (definição)

- **Onde:** nutrição — simulação `fat_loss` (homem 95 kg) e o caso da mulher de 48 kg do
  `00-EXECUTIVE-SUMMARY`.
- **Revelou:** **meta calórica sem piso** — corte gera meta abaixo da TMB (996 kcal) sem alerta nem
  checagem de disponibilidade energética (NU-01); proteína 2,4 g/kg na definição, **acima** do teto
  do curso (NU-10).

## 5. Recomposição

- **Onde:** integração 03-bioimpedancia (%G 24→26→32).
- **Revelou:** **uma única medição de %G troca o objetivo** do gerador de treino
  (hypertrophy→recomp) sem exigir tendência de ≥2 medições nem confirmação (SF-03e); o ramo
  "weight_loss se %G>30" é **inalcançável** (o teste `>25` retorna antes).

## 6. Força

- **Onde:** integração 07-mudanca-objetivo (`strength`).
- **Revelou:** **quatro normalizadores de objetivo divergem** para o mesmo atleta (perfil
  `maintenance`, treino `strength`) (IN-07a); o Coach **recusa** `set_goal 'strength'` ("objetivo
  inválido"), embora força seja objetivo comum do natural (IN-07d).

## 7. Corredor

- **Onde:** cardio S1 (hipertrofia + corrida 3×, 6 sem) e S6 (meio-maratonista, 45 km/sem, prova em
  6 sem).
- **Revelou:**
  - `autopilot` e `cardio-plan` prescrevem **doses diferentes** para o mesmo atleta (3×35 min/13 km
    × 3×30 min/8 km) apesar de "fonte única declarada" (TC-03);
  - o **longão regride** abaixo do atual na fase build (16 × 18 km) (TC-09);
  - o nível **"competitivo" é inalcançável** (a rota só conta 8 semanas e o motor exige ≥12) (TC-11);
  - a meta de km exige **pace impossível** para o atleta (4:21/km vs 5:00 habitual) (TC-08).

## 8. Baixa recuperação

- **Onde:** integração 01 (déficit + volume + cardio + sono ruim); cardio S2f (recuperação baixa +
  fase build).
- **Revelou:**
  - `recovery-engine` **não considera o déficit calórico**; com recuperação crítica, `decide()`
    ainda manda **aprofundar o déficit** (IN-01a/c);
  - nenhuma saída nomeia a **combinação** (déficit+volume+cardio+sono) como causa única (IN-01g);
  - o motor de cardio **contém** sessões e rebaixa intensidade quando recebe recuperação baixa
    (TC-29 OK), mas a **rota não passa** recuperação ao motor de interferência (TC-30).

## 9. Restrição física

- **Onde:** integração 02 (joelho `recovering`, ombro `shoulder`); cardio S3 (mesmos valores).
- **Revelou:** o cardio **libera corrida** para joelho em reabilitação e cai no ramo "membro
  inferior" para ombro (TC-32/33); o Safety Engine **libera indevidamente** avanço/passada/hack/
  recuo (SF-02a); o **Coach aplica** exercício restrito após "Aplicar" (`ok:true`) (AI-02i/j). As três
  rotinas de segurança **discordam** (restricted × caution × allow) (SF-02d).

## 10. Dados insuficientes

- **Onde:** cardio S4 (sem relógio/FC); integração 04 (sem wearable).
- **Revelou:** sem FC/idade o motor **inventa FCmáx** (190/192, idade padrão 30) e monta 5 zonas
  (TC-16/17); sem wearable a recuperação vira **"good" (75)** em vez de "desconhecida" (SF-04a); uma
  leitura de **3 semanas atrás** é tratada como atual (score 100 "excellent") (SF-04c).

## 11. Retorno de pausa

- **Onde:** integração 06 (45 dias parado).
- **Revelou:** `recovery-engine` diz **"totalmente recuperado" (98)**; `decide()` sugere
  **progressão/PR** na volta (IN-06a/b); Coach (athlete-context 40) × recovery-engine (98) leem o
  mesmo retorno de formas opostas (IN-06d) — **destreino não é reconhecido**.

---

## Resumo

| Perfil | Frente(s) | Achado central |
|---|---|---|
| Iniciante sem histórico | treino, cardio | volume/longão/pace irreais sem dados |
| Intermediário c/ histórico | treino | volume inflado por aquecimento e diluído por janela fixa |
| Avançado c/ prioridade | treino | prioridade e Top Set+Back-off prometidos, não entregues |
| Corte | nutrição | meta sem piso calórico |
| Recomposição | integração | 1 medição troca objetivo sem tendência/confirmação |
| Força | integração | 4 normalizadores divergem; objetivo recusado |
| Corredor | cardio | doses divergentes, longão regride, pace impossível |
| Baixa recuperação | integração, cardio | recuperação ignora energia; déficit aprofundado |
| Restrição física | integração, cardio | segurança não trava nada; Coach aplica restrito |
| Dados insuficientes | cardio, integração | FCmáx/recuperação inventadas como se medidas |
| Retorno de pausa | integração | destreino lido como "recuperado"; sugere PR |

Nada aqui é previsão clínica. São perfis sintéticos para expor o comportamento dos motores.
