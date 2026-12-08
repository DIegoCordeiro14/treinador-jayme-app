# 25 — Plano de teste de usabilidade

**Objetivo.** Medir se a reformulação proposta (protótipo `23` e, depois, o app real) reduz etapas e tempo, aumenta conclusão e satisfação, sem perder funcionalidade. **Nenhum resultado foi inventado**: este documento define o protocolo e as métricas; os números só existem depois das sessões.

## 1. Participantes

| Perfil | Quantos | Critério |
|---|---|---|
| Alunos atuais do Coach EDN (os autores do feedback incluídos) | 5 | usam o app há ≥ 2 semanas; pelo menos 2 com relógio (Mi Fitness/Health Connect) |
| Alunos novos (nunca abriram o app) | 3 | para J15 |
| Treinador (dono do produto) | 1 | observador, não participante |

Total: 8 participantes, sessões individuais de 45–60 min, celular próprio (Android) e, para 3 deles, também notebook (Web). Consentimento por escrito; gravação de tela com permissão; dados do protótipo são fictícios.

## 2. Rodadas

| Rodada | O que se testa | Quando |
|---|---|---|
| R0 — linha de base | app atual, as 15 tarefas | antes de qualquer mudança (mede o "antes" real) |
| R1 — protótipo | `23` com dados fictícios | após aprovação do pacote, antes de codar |
| R2 — app real (staging/preview da Vercel) | mesmas tarefas após cada onda do roadmap `28` (ondas 1–2 e depois 3–5) | durante a implementação |

Comparar R0 × R1 × R2 por tarefa e por participante.

## 3. As 15 tarefas (mesmas jornadas do `05`)

Instrução lida em voz alta, sem mostrar o caminho. Começa sempre no Início.

| # | Tarefa (como é dita) | Sucesso | Métrica-alvo |
|---|---|---|---|
| T01 | "Me diga o que você faria hoje no app, só olhando a tela inicial." | aponta o treino do dia e a próxima ação em < 20 s, sem rolar | SEQ ≥ 5; tempo < 20 s |
| T02 | "Você se pesou hoje: 85,0 kg. Registre isso." | peso salvo, visível no card | **≤ 3 interações**; < 30 s; 100 % conclusão |
| T03 | "Registre que você almoçou arroz, feijão e frango." | refeição confirmada | ≤ 3 interações + texto; < 60 s |
| T04 | "Crie um plano de treino novo com exercícios." | plano ativo com exercícios | ≤ 4 interações; < 2 min |
| T05 | "No treino de hoje, mude o supino para 4 séries de 6 a 8 repetições." | valor alterado e salvo | **≤ 2 interações para começar a editar**; < 30 s |
| T06 | "Comece o treino e registre a primeira série do primeiro exercício." | série registrada | ≤ 2 toques por série; entende a pergunta das repetições (verbalizar) |
| T07 | "Apague o treino de ontem que foi registrado por engano." | sessão excluída com confirmação | encontra a opção em < 30 s; usa desfazer se quiser |
| T08 | "Agende funcional toda terça e quinta às 19h." | série criada; lê a frase de confirmação | ≤ 6 interações; < 90 s |
| T09 | "Registre que você nadou 40 minutos ontem." | atividade com data de ontem | ≤ 4 interações; data correta |
| T10 | "O app calculou uma meta nova de calorias. Aceite ou recuse." | decisão tomada | encontra em < 20 s; entende o que mudou (verbalizar) |
| T11 | "Na refeição que você registrou, troque 150 g de arroz por 100 g." | quantidade corrigida | ≤ 3 interações; < 30 s |
| T12 | "Descubra se o seu relógio sincronizou hoje e, se não, sincronize." | chega a Dispositivos e interpreta o estado | < 30 s; explica o estado com as próprias palavras |
| T13 | "Você está evoluindo? Responda com o que o app mostra." | responde às 4 perguntas sem ajuda | < 45 s; sem perguntar o significado de termos |
| T14 | "Troque o agachamento por outro exercício de perna, do jeito que preferir." | exercício trocado (na tela ou pelo Coach) | ≤ 3 interações; < 45 s |
| T15 | (novos) "Crie sua conta e chegue ao seu primeiro plano." | plano gerado | ≤ 10 interações; < 5 min; sem travar no gate |

## 4. Métricas

| Métrica | Como medir | Meta (R1/R2 vs R0) |
|---|---|---|
| Interações por tarefa | contagem na gravação | −40 % na média das tarefas T02–T09, T14; T02 ≤ 3; T05 ≤ 2 para acessar edição |
| Tempo por tarefa | cronômetro da gravação | −30 % |
| Taxa de conclusão sem ajuda | sucesso / tentativas | > 90 % |
| Erros | desvios de caminho, toques sem efeito, "voltar" por engano | reportar por tarefa |
| SEQ (Single Ease Question, 1–7) após cada tarefa | "Quão fácil foi?" | mediana ≥ 5,5 |
| SUS (10 itens) ao final | questionário padrão | **≥ 80** |
| Compreensão de termos | 6 perguntas ("o que significa esta frase?") sobre: quantas repetições ainda conseguiria; semana de recuperação; gasto calórico diário estimado; razão de carga; série principal; nota do dia | ≥ 5 de 6 corretas sem ajuda |
| Confiança nos dados | "O peso mostrado é o seu peso atual? Como sabe?" | aponta data e origem |

## 5. Roteiro da sessão

1. Boas-vindas, consentimento, explicação do "pensar alto" (5 min).
2. Perguntas de contexto: frequência de uso, relógio, o que mais incomoda hoje (5 min). Incluir as 7 frases do `01` como cartões: "isso já aconteceu com você?".
3. Tarefas T01–T14 (novos: T15 primeiro) em ordem aleatória por participante, exceto T01 sempre primeiro e T06 depois de T05 (30 min).
4. SUS e perguntas de compreensão (5 min).
5. Encerramento: "se pudesse mudar uma coisa" (5 min).

## 6. Registro

Planilha por participante × tarefa: interações, tempo, sucesso (sim / com ajuda / não), erros, SEQ, citações. Resumo por tarefa: mediana e mín–máx. Relatório em `docs/ux-evolution/results/` com data da rodada. Sem identificar participantes pelo nome.

## 7. Critérios de parada e de aprovação

- R1: se T02, T05 ou T07 falharem para ≥ 2 participantes, revisar o protótipo antes de codar.
- R2: a onda só é considerada concluída quando as tarefas que ela cobre atingem as metas da seção 4 com ≥ 5 participantes.

## 8. Limitações conhecidas

- Protótipo com dados fictícios: não mede desempenho real de rede nem o efeito de dados do usuário.
- 8 participantes medem usabilidade, não estatística de população.
- As contagens do `24` são metas de projeto, verificadas apenas aqui.
