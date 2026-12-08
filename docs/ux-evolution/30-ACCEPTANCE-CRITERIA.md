# 30 — Critérios de aceitação

Cada critério é verificável (teste automatizado do `27`, sessão do `25` ou inspeção) e aponta a onda do `28`. Um critério "exige aprovação" só vale se a decisão correspondente for aprovada; caso contrário, a funcionalidade atual é preservada como está.

## A. Globais (todas as ondas)

| ID | Critério | Verificação |
|---|---|---|
| AC-G1 | 100 % das 210 funcionalidades do `03` continuam acessíveis (por menu, link contextual ou URL), conforme `26` | R-03 + lista de rotas |
| AC-G2 | Nenhum motor, fórmula, política de RLS ou contrato de API é alterado sem item aprovado no `28` §3 | revisão de PR + INV-01..INV-05, INV-10, INV-11 |
| AC-G3 | Nenhuma mensagem de infraestrutura chega à tela | INV-14 |
| AC-G4 | Identidade Volt preservada: tokens inalterados; sem hex fora dos tokens em componentes novos | INV-15 |
| AC-G5 | Tipografia ≥ 12 px; alvos ≥ 44 px (56 px na barra, 52–56 px na execução) | axe + lint de classes |
| AC-G6 | Toda tela tem estado de carregando (skeleton), erro (com tentar de novo), vazio (com 2–3 ações) e offline | checklist por tela, R-xx |
| AC-G7 | Toda ação destrutiva: rótulo com verbo, confirmação padrão com consequência escrita e desfazer quando reversível | grep de `window.confirm` = 0; e2e |
| AC-G8 | Termos do glossário (`19`) não aparecem no nível 1 e 2 sem a forma natural | busca de strings |
| AC-G9 | WCAG 2.2 AA: sem violações críticas/sérias no axe; TalkBack e NVDA nas 15 jornadas | `20` plano |
| AC-G10 | PT-BR com acentos; "R$" nunca "$" sozinho; sem promessas de resultado | revisão de strings |

## B. Por jornada

| ID | Jornada | Critério | Onda |
|---|---|---|---|
| AC-J01a | Início | Exatamente um "Iniciar treino" e uma "Sua próxima ação" na primeira dobra (390×844) | 2 |
| AC-J01b | Início | "Hoje" idêntico no cabeçalho e no card às 23h59 em Brasília | 2 (QW) |
| AC-J01c | Início | Cards Peso, Nutrição, Recuperação, Cardio abrem a ação em 1 toque | 2 |
| AC-J01d | Início | Em erro de uma API, o bloco mostra "tentar de novo" e os demais seguem | 1–2 |
| AC-J02a | Peso | Do Início, peso salvo em ≤ 3 interações; card e Evolução atualizados sem recarregar | 2 |
| AC-J02b | Peso | Card e cabeçalhos mostram valor, data e origem; a bio nunca aparece rotulada como "peso" sem data | 2 (QW) |
| AC-J02c | Peso | Com bio de 89 kg e pesagem de 85 kg (mesmo dia e dias diferentes), todas as telas mostram 85 kg **se aprovada** a precedência do `11` §6.3 | 5 |
| AC-J02d | Peso | Diferença acima do limite de tendência mostra "Está correto?" na folha; confirmar libera o alvo | 5 (aprovação) |
| AC-J02e | Peso | "Recalcular metas?" mostra meta atual × nova e só aplica após confirmar | 5 (aprovação) |
| AC-J03a | Refeição | Segunda abertura do registro começa limpa | QW |
| AC-J03b | Refeição | Refeição do horário pré-selecionada; recentes/favoritos no topo; Enter envia texto | 5 |
| AC-J03c | Refeição | Fração consumida disponível para foto e texto; total visível mesmo com item sem base (com aviso) | 5 |
| AC-J04a | Criar plano | Plano com exercícios em ≤ 4 interações; prévia editável; substituição só com confirmação explícita | 3 |
| AC-J05a | Editar exercício | Tocar em "séries × reps" permite editar na hora; salvo ao sair do campo; Desfazer por 8 s; versão de plano registrada | 3 (aprovação) |
| AC-J05b | Editar exercício | ⋯ oferece Trocar, Remover, Duplicar, Mover; reordenar persiste `order_index` | 3 (aprovação) |
| AC-J06a | Execução | Série registrada em ≤ 2 toques com sugestão; "última vez" visível; RIR em três respostas com definição correta | 3 |
| AC-J06b | Execução | Técnica por botão; substituir exercício disponível; descanso com pausar e ±; motivo em frase | 3 |
| AC-J06c | Execução | "Salvar no plano" grava `target_rir` planejado e a técnica | QW/3 |
| AC-J07a | Excluir | Histórico permite excluir sessão com confirmação (consequência escrita) e desfazer; gráficos recalculam | 3 (aprovação) |
| AC-J07b | Excluir | Remover exercício e excluir plano usam o diálogo padrão; texto do plano diz que sessões ficam | 3 |
| AC-J07c | Excluir | Lixeira do Histórico do Cardio responde no próprio Histórico | QW |
| AC-J08a | Agendar | Série semanal criada em ≤ 6 interações; frase "toda terça e quinta às 19h" exibida; local/objetivo/flexibilidade preservados | 4 |
| AC-J08b | Agendar | "Toda a série" reagenda de fato; "É a mesma?" funciona em ocorrência de série | QW/4 |
| AC-J08c | Agendar | Editar e pausar série disponíveis na UI | 4 (aprovação) |
| AC-J09a | Atividade | Um único formulário em Calendário, Cardio e "+"; 78 modalidades; data/hora obrigatórias com padrão agora | 4 (aprovação) |
| AC-J09b | Atividade | Calendário diferencia família por cor também no realizado; sem item duplicado no painel do dia | 4 |
| AC-J10a | Meta | Banner "Nova meta" com Aplicar/Manter aparece na Nutrição quando há `pendingTargets`; Aplicar chama o POST existente | 5 |
| AC-J10b | Meta | Ajustar, Usar calculada e Pausar meta disponíveis; fora da faixa segura mostra aviso | 5 (aprovação) |
| AC-J10c | Meta | Hoje, Plano e Coach IA mostram a mesma meta | 5 |
| AC-J10d | Meta | "Decisão nutricional" não mostra déficit/superávit com menos de 3 dias de registro | QW |
| AC-J11a | Corrigir refeição | Qualquer campo editável; data/hora editáveis; histórico de 7 dias editável; desfazer | 5 (aprovação) |
| AC-J12a | Dispositivos | Tela mostra, por fonte: conectado/não, última sincronização, permissões faltando com "Conceder", pendentes e falhas em frases; "Sincronizar agora" e "Desconectar Strava" | 4 (aprovação) |
| AC-J12b | Dispositivos | Strava acessível na web; erro de configuração não mostra JSON | 4 |
| AC-J13a | Evolução | Topo responde evoluindo? quanto? atenção? dados atualizados? em ≤ 4 linhas; um motor de projeção no nível 1 | 6 |
| AC-J13b | Evolução | Taxa sem ×2; Twin rotulado corretamente; seção Recuperação | 6 |
| AC-J14a | Coach | Botão contextual em Treino, Cardio e Evolução; resposta em resumo → recomendação → ação | 6 |
| AC-J14b | Coach | Cartões de ação persistem ao reabrir; roteador atua sem `agentHint` forçado | 6 (aprovação) |
| AC-J14c | Coach | Pedido de mudar meta ou peso gera proposta pelo portão com prévia; quando não puder, diz onde fazer e nunca afirma ter feito | 6 (aprovação) |
| AC-J15a | Onboarding | Novo usuário chega ao primeiro plano em ≤ 10 interações; nenhum campo de prescrição/segurança removido; lista do que falta | 7 |
| AC-J15b | Onboarding | Permissões Android pedidas em contexto e recuperáveis em Dispositivos | 7 |
| AC-J15c | Conta | Exclusão com erro não desloga; desafios não se perdem em falha da IA; skeleton termina offline | QW |

## C. Métricas do teste `25` (aceitação do pacote)

| Métrica | Meta |
|---|---|
| Interações (T02–T09, T14) | −40 % vs R0 |
| Tempo | −30 % vs R0 |
| Conclusão sem ajuda | > 90 % |
| SUS | ≥ 80 |
| Peso (T02) | ≤ 3 interações, 100 % conclusão |
| Acesso à edição (T05) | ≤ 2 interações |
| Compreensão de termos | ≥ 5/6 |

## D. Critérios de não-regressão

Todas as INV-01..INV-15 do `27` verdes ao fim de cada onda; nenhuma linha do `26` com "Preservada = Sim" pode ficar sem caminho.
