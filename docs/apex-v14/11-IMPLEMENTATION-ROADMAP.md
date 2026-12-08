# 11 — Roteiro de implementação (após aprovação)

Nada aqui começa sem sua autorização explícita (Etapa 7 do protocolo). Cada onda: diff pequeno, `tsc`, lint, suítes `npm run test:*`, e2e `scripts/v10/*`, `audit-screens.mjs --strict` em 360/390/412/768/1280, capturas antes/depois, checklist atualizado e plano de volta (revert do commit da onda). Deploy só com autorização por onda.

## Onda 0 — Decisões (você)
1. Marca: **Laranja EDN** (recomendado) ou Volt.
2. Quais propostas com backend entram (M-01/02 portão do Coach, M-03 data da bioimpedância, M-11 editar refeições, M-12 trechos de laudo, M-13 URLs assinadas, M-21 exames de imagem, tabela `exercise_media`).
3. Orçamento e origem da mídia de exercícios (gravação própria × 3D encomendado × catálogo licenciado).

## Onda 1 — Segurança de dados e confiança (P0/P1, antes do visual)
- M-01/M-02 portão de confirmação do Coach (backend aprovado) + `ActionPreview`.
- M-06 fila offline visível; M-05 consentimento; M-07 esconder notificações sem entrega (ou instalar plugin).
- M-08 saneamento do catálogo de mídia (links de busca, quebrados, suspeitos, duplicados) e remover saída para o YouTube durante o treino.
- Esforço: ~1 semana. Risco: mudança de contrato do `ai-coach` (testar as 25 ações).

## Onda 2 — Tokens e shell
- Trocar valores dos tokens (`--edn-*`) para Midnight/Slate + `--line-strong`, Perigo #FF6B8A e Atenção #F5D04C; regra "ícone + texto" nos estados.
- Shell: barra lateral agrupada por domínio, trilho de ícones 761–1100 px, barra inferior mantida.
- Esforço: 2–3 dias (tokens já centralizados desde o V10).

## Onda 3 — Treino
- Execução (J12), descanso (J13), resumo (J14), pré-treino (J11), plano/edição/versões (J10), progressão/deload (J15), biblioteca e detalhe (J18/J19) com `ExerciseMediaPlayer` (mídia só quando aprovada; senão estado "sem mídia" honesto).
- Esforço: ~1,5 semana.

## Onda 4 — Hoje, calendário, cardio, nutrição
- J04/J05, J06 (programar), J20–J23, J24–J27 + J51; refeição por foto com estimativa antes de confirmar (M-04).
- Esforço: ~1,5 semana.

## Onda 5 — Corpo, saúde, coach, dados, social, conta
- J28–J32 (bioimpedância com data, M-03), J33–J35 (M-10, M-12), J37–J40, J41–J45, J01–J03, J46.
- Esforço: ~1,5 semana.

## Onda 6 — Android, offline, acessibilidade, desempenho
- Teste em aparelho físico (lista em `10`), M-19 (consolidar dados, LCP Nutrição), TalkBack, zoom 200%, rotação.
- Esforço: ~1 semana + tempo de aparelho.

## Onda 7 — Regressão e entrega
- Todas as suítes, e2e, auditoria estrita em 5 larguras, capturas comparativas finais, documentação, checklist.

## Fora do escopo visual (propostas separadas)
M-21 exames de imagem · tabela `exercise_media` e produção de mídia · M-18 remoção da árvore legada · tema Volt como opção.

**Estimativa total (front + backend aprovado): 7–8 semanas de desenvolvimento**, sem contar produção de mídia.
