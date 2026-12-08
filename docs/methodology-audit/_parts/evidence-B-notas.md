# Evidências B — Progressão, estagnação, deload, periodização, técnicas de intensidade, descanso

## Contagem
- **29 ensinamentos** registrados (EV-B-01 a EV-B-29).
- Por classe: **JAYME_EXPLICIT 22**, **JAYME_CONTEXTUAL 3** (EV-B-22, EV-B-25, EV-B-27), **JAYME_INFERRED 1** (EV-B-18, só fonte secundária), **CONFLICTING 0**.
- Vídeos-fonte principais: `O7SYg0kC__4` (6 métodos de progressão), `KSm4LeXNQ7g` (progresso/periodização/platô), `6g_r2qvs4V8` (lei da acomodação), `Fa_x86CbErU` e `JJ4mfrU1a0U` (dupla progressão + Top Set/Back-off), `cOxJmoiZf0U` (descanso), `o-I40Rif2I4`/`Fp4z1IPKlvk`/`Z06tLy7qMcg` (técnicas de intensidade), `1O5o73YnsLo` (deload).

## 5 pontos mais importantes
1. **Progressão é um sistema de ciclos, não "+5 kg por treino".** Jayme ensina 6 métodos concretos e intercambiáveis (reps, séries, %RM, pausa isométrica no sticky point, redução de descanso, dupla progressão), sempre com reset + aumento de carga ao travar (EV-B-01 a EV-B-08). É o coração do tema e é explícito.
2. **Top Set + Back-off e dupla progressão são JAYME_EXPLICIT, não inferência.** Os gaps TR-01/03/19 e TR-14 tratam isso como `JAYME_INFERRED`; os vídeos descrevem a estrutura em detalhe (EV-B-07, EV-B-08, EV-B-09). Sobe a confiança desses gaps.
3. **Progresso ≠ só carga/reps.** Técnica, velocidade concêntrica, controle excêntrico e tempo sob controle contam como progresso; não se troca exercício que ainda evolui (EV-B-10, EV-B-11, EV-B-12). Contradiz diretamente a lógica de tendência só por carga e a rotação por platô (TR-13/14/15).
4. **Descanso entre séries = auto-sugerido, guiado por recuperação/FC.** O melhor intervalo é o percebido pelo próprio atleta, com fadiga tratada como sistêmica e descansos maiores favorecendo desempenho e hipertrofia a longo prazo (EV-B-19, EV-B-20, EV-B-21). Dá base explícita para quase toda a frente de descanso (RS-01, RS-06, RS-07, RS-17).
5. **Técnicas de intensidade existem, mas são secundárias à sobrecarga progressiva.** Super série/bi-set (grupos antagonistas, para volume em menos tempo), drop set, parciais e dropset mecânico são "volumizadoras", não crime, mas "dificultam um pouco o progresso" (EV-B-23 a EV-B-27). O app anuncia essas técnicas sem implementá-las (TR-30, RS-08).

## Confirmações: onde o app segue o Jayme
- **Margem do iniciante (RIR/intensidade):** Jayme diz que iniciante não expressa intensidade bem (usa 40-60% do máximo) — alinha com dar margem maior ao iniciante (EV-B-29 / TR-05).
- **Top Set + Back-off** como estrutura: o app já tem o conceito no catálogo de tipos de série (confere na intenção, diverge na execução).
- **Dupla progressão** existe como motor no código (`double-progression-engine`) — a ideia está certa, mas o motor está morto (TR-14).

## Divergências: onde o app contraria ou ignora o Jayme
1. **Tendência de progressão só por carga máxima** (TR-13/15) contra EV-B-10/11/12: Jayme valoriza reps na mesma carga, técnica e controle; o app pode trocar exercício que estava evoluindo.
2. **Periodização por calendário** (semana % 5, TR-27) contra EV-B-15/16: para Jayme periodização é manejo adaptativo das variáveis (volume, faixa de reps, ordem), não fase fixa de calendário.
3. **Descanso não específico** (RS-01/02/06/07) contra EV-B-19/20: o app não usa FC, percepção, demanda sistêmica nem zona de reps; dá o mesmo descanso para leg press e remada, e para top e back-off.
4. **"Upgrade" cortando descanso** (RS-17) contra EV-B-21: Jayme diz que descanso curto prejudica volume load e desempenho; densidade é a última opção, não um upgrade.
5. **Técnicas de intensidade anunciadas e inexistentes** (TR-30, RS-08) contra EV-B-23/24/26: o app promete rest-pause/isometrias/bi-sets sem contrato de dados.

## Regras numéricas do app SEM respaldo nos vídeos (atenção)
- **Deload por nível: iniciante -10% carga / inter-avançado -50% volume, gatilho de 2 microciclos** (TR-16). Nos vídeos só há menção genérica a "deload / semana de regeneração" (EV-B-17); os percentuais vêm só da fonte secundária → **JAYME_INFERRED, confiança baixa** (EV-B-18).
- **Landmarks MEV 8 / MAV 12-18 / MRV 22** (TR-08/TR-11): Jayme fala em **8 a 20 séries/grupo/semana** (EV-B-28). O piso 8 bate; o teto 22 não aparece — ele cita 20 como teto. Números MAV intermediários não têm fonte nos vídeos.
- **Incrementos de descanso do adaptive-rest-engine** (RS-24) e **feeder 68-82%** (TR-28): sem nenhum número correspondente nos vídeos.
- **%RM da progressão por intensidade** (70/75/80%) é do próprio Jayme (EV-B-03), mas os **números de deload/feeder do app não são**.

## O que não deu para achar no tema
- **Cluster set e myo-reps:** nenhuma menção nos vídeos (termos ausentes). Sem evidência.
- **Pré/pós-exaustão:** sem evidência explícita nos vídeos.
- **Periodização em blocos vs. ondulatória vs. linear nominalmente:** Jayme fala de "estruturas de periodização" e cita base do powerlifting, mas não nomeia nem descreve os três modelos distintamente — o detalhamento linear/blocos/ondulante em TR-27 é inferência, sem fonte em vídeo.
- **Excêntrica/tempo como método dedicado:** aparece só como componente de "progresso" (EV-B-10) e isometria pontual (`Fa_x86CbErU`), não como técnica prescrita com parâmetros.
- **Números exatos de descanso (segundos) por tipo de série:** Jayme defende o auto-sugerido e critica 45-60s como pouco (EV-B-22), mas não dá uma tabela de tempos.

Obs.: as transcrições são legendas automáticas (PT-BR), com erros ("Stick point" = sticky point, "top sete" = top set, "zoris" = Zatsiorsky). As citações estão como aparecem; números suspeitos foram marcados com confiança menor. Não se declara fidelidade de 100%.
