# APEX V14: cobertura funcional do protótipo (2ª rodada)

Fonte: `02-FUNCTIONAL-COVERAGE.csv` (F-001 a F-191) comparado ao código atual do protótipo em `prototype/*.js`, que é a referência, depois das correções da 1ª rodada. O resultado linha a linha está em `02b-V14-COVERAGE.csv`.

**Critério (o mesmo da 1ª rodada).** COMPLETA exige o fluxo principal, as ações-chave e os estados relevantes citados no inventário. Uma jornada com título parecido não basta. Um botão que só dispara toast conta como ação representada, exceto quando o comportamento real depende de uma folha, de uma confirmação ou de um estado que não aparece. Nesse caso, o item fica PARCIAL.

## 1. Contagem

### Funcionalidades reais (F-001 a F-166, sem F-167 HealthKit, que não se aplica)

| Classificação | 1ª rodada | Agora | % de 166 |
|---|---:|---:|---:|
| COMPLETA | 44 | 65 | 39,2% |
| PARCIAL | 98 | 101 | 60,8% |
| AUSENTE | 24 | 0 | 0% |
| **Total** | 166 | **166** | 100% |

- **Cobertura completa:** 65/166 = **39,2%** (antes 26,5%).
- **Cobertura completa + parcial:** 166/166 = **100%** (antes 85,5%).
- Das 24 ausentes, 15 viraram COMPLETA e 9 viraram PARCIAL. Também passaram de PARCIAL para COMPLETA: F-011, F-018, F-020, F-021, F-024, F-026, F-033, F-038, F-047, F-053 e F-063.

### Propostas inventadas no V13 (F-168 a F-191)

| Classificação | 1ª rodada | Agora |
|---|---:|---:|
| NOVA, rotulada | 10 | 18 |
| NOVA, não exibida | 5 | 5 |
| INADEQUADA: proposta sem rótulo | 9 | **1** (F-176) |

## 2. Itens AUSENTES restantes

Nenhum.

## 3. Propostas sem rótulo restantes

| ID | Onde | Correção |
|---|---|---|
| F-176 Comparar bioimpedâncias por datas | J29 "antes e depois": seletores De/Até sem rótulo. J30 "comparar" já está rotulado | Pôr `newTag('Hoje só compara a última com a penúltima')` em J29 |

Rotuladas, mas ainda com vazamento (um texto sem rótulo que apresenta a proposta como algo que já existe):
- F-168: J40 cita "check-ins" em "padrão" e "sem relógio".
- F-178: o ícone de editar por refeição em J24 não tem rótulo.
- F-179: J37 "ação aplicada" mostra "Aplicado ao plano (versão 4)".
- F-181: J15 "deload sugerido" cita "Semana 5 do mesociclo".
- F-182: J12 "A seguir" mostra o chip "mídia em revisão".

Fora do inventário e ainda sem rótulo:
- J46: "Unidades", "Economia de dados" e "Reduzir animações".
- J17: filtros por dia do plano e por período.
- J33: condições "Encerradas".
- J21: "Correr sem GPS (só tempo)".
- J49: na lista "Sem internet", a promessa "Registrar refeição por busca/manual · funciona" precisa ser confirmada.

Inconsistência nova: J23 afirma "Sincronização em segundo plano · a cada 6 h · ativa", mas o agendamento real (F-166) não é verificável no repositório, e J40 diz "a cada abertura do app".

## 4. Principais lacunas PARCIAL restantes, por jornada

**Toast no lugar de confirmação.** Seis itens disparam só um toast onde o app real precisa de uma folha de confirmação:
- Excluir plano em J10 "editando" (F-040).
- Descartar treino em J14 (F-064).
- Remover condição com aviso de documentos em J33 (F-133).
- Limpar histórico em J37 "conversas" (F-144).
- Replay com pausar/retomar/sair em J22 (F-083).
- Story com escolha vídeo/imagem, progresso e plano B em J22 (F-085).

**J01 Acesso**
- Mostrar/ocultar senha e estado "entrando…" (F-002).
- Google em "criar conta" e erro de OAuth (F-003).
- Confirmação de senha e erros de validação (F-004).
- Estado "verificando link" (F-006).

**J03 Perfil**
- Estado "<80%" visível (F-010).
- Remover foto e erro de arquivo (F-013).
- Aba Saúde com busca de exercícios e favorito/não gosto/proibido (F-012).

**J04 Início**
- 4º passo "Primeiro treino" com marcação de concluído (F-023).
- "Momento-treino" e "pode tentar PR" no EDN 360 (F-025).
- Briefing com Atualizar e aviso de platô (F-028).
- Alertas perigo/atenção/info com cores distintas (F-029).
- Plano ativo dentro do bloco recolhível (F-032).
- Card de condições ativas (F-030).
- Composição corporal com barra de IMC (F-031).

**J07/J08/J10 Plano**
- "Aplicar/Dispensar" por item de progressão (F-042).
- Estado "bloqueado <80%" e diálogo nome/descrição (F-034).
- Curtir/não curtir por exercício em J10 (F-041).
- "Ver evolução do treino" em J10 (F-043).

**J12 Execução**
- Marca de exercício concluído nas abas e anterior/próximo (F-048).
- "Registrar" desabilitado sem dados (F-049).
- "Preencher cargas sugeridas" e alerta de estagnação (F-051).
- Cores por tipo e os tipos feeder/corretiva (F-052).
- Confirmação ao remover série com carga (F-054).
- Dica da IA e estado "IA indisponível" (F-057).

**J14**: FC/calorias do relógio e "7 de 7 exercícios" (F-062).

**J17**: seta de progressão e análise do Coach em "sessão expandida" (F-070).

**J06 Calendário**
- Descanso marcado no mês (F-071).
- Planejado e "Nenhum treino neste dia" (F-072).
- Abas Cardio/Nutrição por dia (F-073).
- Data de início, estado "gerando" e resultado em "programar treinos" (F-044).

**J20–J22 Cardio**
- Abas Evolução/Histórico/Projeção (F-076).
- Seletor 5/10/21/42 km (F-092).
- Estados carregando/erro da análise do Coach (F-089).
- Cartão Autopilot com Aplicar/Manter (F-091).
- "Excluir definitivamente" na lixeira (F-088).
- "Descartar" em J21 "restaurada" (F-080).
- Qualidade do GPS, insights e "salvo offline" no resumo (F-082).
- Estado "sem GPS" em J22 (F-084).
- Desfazer após excluir (F-087).

**Nutrição**
- Bloco de dados do relógio em J24 (F-094).
- 4 atalhos ↺ de refeições habituais em J25 (F-101).
- "Como chegamos nos números" (F-105) e "Calcular" (F-108) em J27.
- Formulário de refeição do plano (F-111).
- Macros, ciclagem de carboidratos e hidratação (F-110).
- Estado carregando/erro do Nutricionista IA (F-109).

**Evolução**
- Gráfico de músculo (F-118).
- Pergunta guiada (F-115, F-119).
- Histórico de medidas (F-120).
- Período, top set e ponto fraco em J31 (F-122).
- "Atual × com ajustes" com ActionCard e 30/60/90 em J32 (F-128, F-129, F-147).

**Coach**
- Envio automático da pergunta em "pergunta pré-preenchida" (F-142).
- Limite de 8 MB e erro de arquivo grande em J09 (F-145).
- A interferência deve levar a uma ação de cardio, não de quadríceps (F-149).

**Comunidade**
- "Carregar mais" (F-150).
- Lista de equipes com Entrar/Sair (F-154).
- Diálogo de criar equipe e erro de código (F-155).
- "Participar" em desafio (F-157).

**Sistema**
- Banner global de atualização (F-163).
- Passo "instalar apps" e como reabilitar permissões (F-162).
- Estados offline de corrida, atividade manual, medidas e bioimpedância (F-161).
- "Diagnosticar" e "Sincronizar agora" (F-138).
