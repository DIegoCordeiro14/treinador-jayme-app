# 11 — Mockups Web (desktop ≥ 1024 px e tablet) — 12 telas do bloco 97

> Convenções: fundo `zinc-950`, cards `zinc-900` com borda `zinc-800`, destaque **Volt** `#C8FA75` (`edn-primary`),
> aviso `edn-warning` (sempre com ícone), erro `edn-danger`. `[▶]` = botão tocar/pausar, `[⤢]` = tela cheia,
> `[0,5×]` = velocidade, `◉` = chip ativo, `○` = chip inativo. Variantes: **T** thumb · **M** mini · **F** full.
> O protótipo navegável em `prototype/index.html` é mobile-first; estas telas mostram a composição em telas largas.

---

## 1. Biblioteca de exercícios (`/app/exercicios`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ Coach EDN  ▸ Exercícios                                   🔍 Buscar exercício…   [Filtros] │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ Grupo: ◉Todos ○Peito ○Costas ○Ombros ○Pernas ○Braços    Equip.: ○Barra ○Halteres ○Cabo    │
│ ☐ Só com animação (87 de 134)                                                             │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ ┌─────────────────────┐ ┌─────────────────────┐ ┌─────────────────────┐ ┌───────────────┐│
│ │ ╔═════════════════╗ │ │ ┌─────────────────┐ │ │ ┌─────────────────┐ │ │ ┌───────────┐ ││
│ │ ║  M · TOCANDO    ║ │ │ │  M · poster     │ │ │ │  M · poster     │ │ │ │ M·poster  │ ││
│ │ ║  (loop, ativo)  ║ │ │ │  [▶]            │ │ │ │  [▶]            │ │ │ │ [▶]       │ ││
│ │ ║ Lado ▾   ☁✓     ║ │ │ │            ☁    │ │ │ │            🔒   │ │ │ │           │ ││
│ │ ╚═════════════════╝ │ │ └─────────────────┘ │ │ └─────────────────┘ │ │ └───────────┘ ││
│ │ Supino Reto (barra) │ │ Supino c/ Halteres  │ │ Agachamento Livre   │ │ Remada Curv.  ││
│ │ Peito · Barra · ★★  │ │ Peito · Halter · ★  │ │ Pernas · Barra · ★★★│ │ Costas · Barra││
│ │ ♥                 › │ │ ♡                 › │ │ ♡                 › │ │ ♡           › ││
│ └─────────────────────┘ └─────────────────────┘ └─────────────────────┘ └───────────────┘│
│ ┌─────────────────────┐ ┌─────────────────────┐ ┌─────────────────────┐                  │
│ │ ┌─────────────────┐ │ │ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ┐ │ │ ┌─────────────────┐ │                  │
│ │ │  M · poster     │ │ │   🎬 Demonstração   │ │ │  M · poster     │ │   …              │
│ │ │  [▶]            │ │ │   em vídeo (YouTube)│ │ │  [▶]            │ │                  │
│ │ └─────────────────┘ │ │ └ ─ ─ ─ ─ ─ ─ ─ ─ ┘ │ │ └─────────────────┘ │                  │
│ │ Rosca Direta        │ │ Face Pull           │ │ Puxada Aberta       │                  │
│ └─────────────────────┘ └─────────────────────┘ └─────────────────────┘                  │
└──────────────────────────────────────────────────────────────────────────────────────────┘
Hierarquia: 1 só card com loop (o mais visível ou o sob hover por 250 ms). Os demais: poster + [▶].
Card sem mídia aprovada mostra exatamente o componente de hoje (capa do YouTube ou "em produção"), nunca
poster de outro exercício. Ícones: ☁✓ disponível offline · ☁ não baixado · 🔒 só com internet (licença).
```

## 2. Detalhes do exercício (rota própria ou Dialog largo)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ ‹ Voltar          Supino Reto (barra)                                      ♥  ⋯            │
├────────────────────────────────────────────┬─────────────────────────────────────────────┤
│ ╔════════════════════════════════════════╗ │ Músculos                                    │
│ ║                                        ║ │  Primários   ● Peitoral maior               │
│ ║           F · loop 16:9                ║ │  Secundários ○ Tríceps  ○ Deltoide anterior  │
│ ║                                        ║ │  [Ver mapa muscular]                        │
│ ║  [▶] [0,5×] ◉Frente ○Lado ○Costas [⤢] ║ │                                             │
│ ╚════════════════════════════════════════╝ │ Como executar                           ▾   │
│ Fonte: equipe EDN · v2 · ☁✓ offline        │  1. Deite no banco, pés firmes no chão…      │
│                                            │  2. Pegada um pouco mais larga que os ombros │
│ ─ Instruções (expansível) ─────────────── ▸│  3. Desça a barra controlada até o peito     │
│ ─ Dicas ─────────────────────────────── ▸  │ Erros comuns                            ▸   │
│ ─ Erros comuns ─────────────────────── ▸   │ Alternativas                                │
│                                            │  [T] Supino c/ Halteres  [T] Supino Máquina  │
└────────────────────────────────────────────┴─────────────────────────────────────────────┘
Regras: autoplay muted; chips de ângulo só para ângulos aprovados; "Fonte/atribuição" visível quando a licença exigir.
```

## 3. Execução — desktop (animação à esquerda, séries à direita)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ Treino A · Peito e tríceps          ⏱ 00:18:42 sessão          Exercício 2 de 7   [Sair] │
├──────────────────────────────────┬───────────────────────────────────────────────────────┤
│ ╔══════════════════════════════╗ │ Supino Reto (barra)                 Meta: 4 × 8–10    │
│ ║                              ║ │ ┌─────┬──────────┬──────────┬─────────┬─────────────┐ │
│ ║        F · loop 16:9         ║ │ │ Sér │ Anterior │ Carga kg │  Reps   │             │ │
│ ║                              ║ │ ├─────┼──────────┼──────────┼─────────┼─────────────┤ │
│ ║ [▶] [1×] ◉Lado ○Frente  [⤢] ║ │ │  1  │ 60 × 10  │ [ 62,5 ] │ [ 10 ]  │ [✓ Concluir]│ │
│ ╚══════════════════════════════╝ │ │  2  │ 60 × 9   │ [ 62,5 ] │ [  9 ]  │ [✓ Concluir]│ │
│ ● Peitoral  ○ Tríceps ○ Deltoide │ │  3  │ 60 × 8   │ [      ] │ [    ]  │ [  Concluir]│ │
│ ▸ Instruções  ▸ Erros comuns     │ │  4  │ —        │ [      ] │ [    ]  │ [  Concluir]│ │
│                                  │ └─────┴──────────┴──────────┴─────────┴─────────────┘ │
│ Próximo: [T] Crucifixo inclinado │ [+ Série extra]                      [Substituir ⇄]    │
│ (pré-carregado)                  │                                                       │
│                                  │ Descanso sugerido: 90 s      [Pular exercício ›]       │
├──────────────────────────────────┴───────────────────────────────────────────────────────┤
│ Atalhos: K tocar/pausar · , . ângulo · F tela cheia · Enter concluir série                 │
└──────────────────────────────────────────────────────────────────────────────────────────┘
Layout em grid 5/12 + 7/12. O player nunca cobre a tabela de séries; o cronômetro da sessão vive no cabeçalho
e não depende do player (falha do vídeo = poster, nada muda à direita).
```

## 4. Edição de treino

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ Editar · Treino A                                                [Cancelar] [Salvar]      │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ ⋮⋮ [T] Supino Reto (barra)        4 × 8–10   90 s    ▸  ⋯                                 │
│ ⋮⋮ [T] Crucifixo inclinado        3 × 12     60 s    ▾  ⋯                                 │
│    ┌──────────────────────────────────────────────────────────────────────────────────┐  │
│    │ ┌──────────────┐  Séries [3]  Reps [12]  Descanso [60 s]  Técnica [Nenhuma ▾]    │  │
│    │ │ M · poster   │  Observação do coach: ______________________________________    │  │
│    │ │ [▶]          │  [Substituir ⇄] [Remover]                                       │  │
│    │ └──────────────┘                                                                  │  │
│    └──────────────────────────────────────────────────────────────────────────────────┘  │
│ ⋮⋮ [T] Tríceps corda              3 × 12     60 s    ▸  ⋯                                 │
│ [+ Adicionar exercício]                                                                   │
└──────────────────────────────────────────────────────────────────────────────────────────┘
Na lista fechada só thumbs (sem vídeo), para não disputar o gesto de arrastar. `mini` aparece só no item expandido.
```

## 5. Substituição de exercício (sheet lateral no desktop)

```
┌─────────────────────────────────────────────┬────────────────────────────────────────────┐
│ (execução ao fundo, escurecida)             │ Substituir "Supino Reto (barra)"       ✕   │
│                                             │ Mesmo grupo · mesmo padrão de movimento    │
│                                             │ ┌────────────────────────────────────────┐ │
│                                             │ │ ╔══════════╗ Supino c/ Halteres        │ │
│                                             │ │ ║ M·ATIVO  ║ Peito · Halteres · ★      │ │
│                                             │ │ ║ Lado     ║ Mesmo ângulo p/ comparar  │ │
│                                             │ │ ╚══════════╝            [Escolher]     │ │
│                                             │ ├────────────────────────────────────────┤ │
│                                             │ │ ┌──────────┐ Supino Máquina            │ │
│                                             │ │ │ M·poster │ Peito · Máquina · ★       │ │
│                                             │ │ │ [▶]      │                           │ │
│                                             │ │ └──────────┘            [Escolher]     │ │
│                                             │ ├────────────────────────────────────────┤ │
│                                             │ │ ┌ ─ ─ ─ ─ ┐ Flexão de braço            │ │
│                                             │ │   🎬 vídeo  Peito · Corpo · ★           │ │
│                                             │ │ └ ─ ─ ─ ─ ┘             [Escolher]     │ │
│                                             │ └────────────────────────────────────────┘ │
│                                             │ Motivo: ○Dor ○Equipamento ocupado ○Outro   │
└─────────────────────────────────────────────┴────────────────────────────────────────────┘
Só o primeiro candidato toca; o player da execução (ao fundo) pausa enquanto a sheet está aberta.
```

## 6. Timer de descanso com próximo exercício

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│                                   DESCANSO                                               │
│                                                                                          │
│                              ┌───────────────────┐                                       │
│                              │      01:12        │   ◯◯◯◯◯◯◯◯◯◯●●●● (anel 90 s)           │
│                              └───────────────────┘                                       │
│                           [-15 s]   [Pular]   [+15 s]                                    │
│                                                                                          │
│   Próximo ─────────────────────────────────────────────────────────────────────────────  │
│   [T 96 px]  Crucifixo inclinado · 3 × 12 · anterior 14 kg        [Ver demonstração ▸]   │
│                                                                                          │
│   ⓘ A demonstração abre numa janela por cima; o descanso continua contando.               │
└──────────────────────────────────────────────────────────────────────────────────────────┘
O timer é dono da tela: nenhum loop automático. "Ver demonstração" abre um Dialog com F; fechar devolve o timer no
mesmo ponto (ele nunca foi pausado).
```

## 7. Visualização muscular

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ Análise muscular · Supino Reto (barra)                                                   │
├────────────────────────────────────┬─────────────────────────────────────────────────────┤
│ ╔════════════════════════════════╗ │        Frente              Costas                   │
│ ║        F · loop                ║ │     ┌──────────┐        ┌──────────┐                │
│ ║  ◉Frente ○Lado          [⤢]   ║ │     │  ██ ██   │        │          │   ██ primário   │
│ ╚════════════════════════════════╝ │     │  ░░      │        │          │   ░░ secundário │
│                                    │     │          │        │          │                 │
│ Primários   ● Peitoral maior       │     └──────────┘        └──────────┘                │
│ Secundários ○ Tríceps ○ Deltoide   │  Toque num músculo → lista de exercícios (M, 1 ativo)│
│ anterior                           │                                                     │
│ Carga semanal nesse grupo: 14 séries (meta 12–18)                                        │
└────────────────────────────────────┴─────────────────────────────────────────────────────┘
Os músculos destacados vêm de `exercise_media.primary/secondary_muscles` (fallback: `exercises`). O destaque
é também texto (chips), não só cor.
```

## 8. Técnica avançada (drop set / rest-pause)

```
┌──────────────────────────────────┬───────────────────────────────────────────────────────┐
│ ╔══════════════════════════════╗ │ Supino Reto (barra) · DROP SET                        │
│ ║        F · loop (a mesma)    ║ │ ┌──────────────────────────────────────────────────┐  │
│ ║ [▶] [1×] ◉Lado ○Frente  [⤢] ║ │ │ ⚠ Drop set: ao falhar, reduza ~20 % da carga e    │  │
│ ╚══════════════════════════════╝ │ │   continue sem descanso. Máx. 2 reduções.         │  │
│ ┌──────────────────────────────┐ │ └──────────────────────────────────────────────────┘  │
│ │ ⚠ Técnica avançada ativa:    │ │ ┌─────┬──────────┬──────────┬────────┬────────────┐   │
│ │   mesma execução, carga cai  │ │ │ 3   │ 62,5 × 8 │ [ 62,5 ] │ [ 8 ]  │ [✓]        │   │
│ │   a cada falha.              │ │ │ 3↓1 │          │ [ 50   ] │ [ 6 ]  │ [ Concluir]│   │
│ └──────────────────────────────┘ │ │ 3↓2 │          │ [ 40   ] │ [   ]  │ [ Concluir]│   │
│                                  │ └─────┴──────────┴──────────┴────────┴────────────┘   │
└──────────────────────────────────┴───────────────────────────────────────────────────────┘
Regra: a animação NÃO muda (é o mesmo movimento). O que muda é a faixa `contextNote` (edn-warning + ícone)
e as linhas ↓ na tabela. Rest-pause: faixa "Pause 15 s e continue com a mesma carga" + mini-timer inline.
```

## 9. Tela cheia

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ ✕ Fechar (Esc)                 Supino Reto (barra) · Lado                     ⚠ Drop set  │
│                                                                                          │
│                                                                                          │
│                         ╔════════════════════════════════════════╗                       │
│                         ║                                        ║                       │
│                         ║        vídeo centralizado 16:9         ║                       │
│                         ║        (máx. 1280 px, fundo preto)     ║                       │
│                         ║                                        ║                       │
│                         ╚════════════════════════════════════════╝                       │
│                                                                                          │
│         [▶ Pausar]   [0,5×]   ◉Frente ○Lado ○Costas      ● Peitoral ○ Tríceps ○ Deltoide │
│                                                                                          │
│ Fonte: equipe EDN · Atalhos: Espaço · S velocidade · ← → ângulo                           │
└──────────────────────────────────────────────────────────────────────────────────────────┘
Container (não o <video>) em fullscreen, para manter chips, músculos e contextNote. Timer/sessão continuam
atrás; um toast discreto "Descanso: 00:41" aparece no canto se houver descanso correndo.
```

## 10. Gerenciamento offline (`/app/ajustes/demonstracoes-offline`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ ‹ Ajustes      Demonstrações offline                                                     │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ Uso                                                                                      │
│ ████████████████████░░░░░░░░░░░░  87 MB de 150 MB        42 exercícios disponíveis offline│
│ Teto: ○50 MB ◉150 MB ○300 MB         Baixar: ◉Só no Wi-Fi ○Sempre ○Nunca                 │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ Conjunto                 Itens    Tamanho    Estado                     Ação              │
│ Treino de hoje             8      2,4 MB     ✓ completo                 [Remover]         │
│ Semana (4 dias)           31      9,8 MB     ⟳ baixando 22/31 (Wi-Fi)   [Pausar]          │
│ Favoritos                 12      3,6 MB     ✓ completo                 [Remover]         │
│ Recentes (30 dias)        19      5,1 MB     ○ aguardando Wi-Fi         [Baixar agora ⚠]  │
│ Planejados (14 dias)       6      1,8 MB     ○ aguardando Wi-Fi         [Baixar agora ⚠]  │
│ Ângulos extras             —      —          sob demanda                —                 │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ 🔒 3 exercícios não podem ficar offline por licença (ver lista)                            │
│ [Limpar tudo]  → ConfirmDialog: "Serão baixadas de novo no Wi-Fi. Treinos e registros não │
│                   são afetados."                                                          │
└──────────────────────────────────────────────────────────────────────────────────────────┘
"Baixar agora ⚠" fora do Wi-Fi mostra o tamanho e pede confirmação ("usa dados móveis").
```

## 11. Carregando

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ ╔════════════════════════════════════════╗                                               │
│ ║  poster nítido (não blur)              ║  Supino Reto (barra)                          │
│ ║                                        ║  ▭▭▭▭▭▭▭▭▭▭ (skeleton dos chips de músculo)   │
│ ║                                        ║  ▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭                            │
│ ║ ▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁ (barra 2 px lime)   ║                                               │
│ ╚════════════════════════════════════════╝                                               │
└──────────────────────────────────────────────────────────────────────────────────────────┘
Sem spinner (DS-03). Barra fina de progresso indeterminado na base do poster. Controles aparecem só em `canplay`.
Após 6 s sem `canplay` → estado Falha (tela 12), sem alarde.
```

## 12. Falha / sem mídia / reduced motion / offline

```
┌────────────────────────────────┐ ┌────────────────────────────────┐ ┌────────────────────────────────┐
│ ╔════════════════════════════╗ │ │ ╔════════════════════════════╗ │ │ ╔════════════════════════════╗ │
│ ║ poster                     ║ │ │ ║ poster                     ║ │ │ ║ cinza · ☁⃠                  ║ │
│ ║  ⓘ Animação indisponível   ║ │ │ ║      [▶ Tocar animação]    ║ │ │ ║  Não disponível offline     ║ │
│ ║    agora                   ║ │ │ ║                            ║ │ │ ║  [Baixar no Wi-Fi]          ║ │
│ ║  [Tentar de novo]          ║ │ │ ║ Imagem estática · movimento║ │ │ ║                            ║ │
│ ║  Imagem estática           ║ │ │ ║ reduzido ativo             ║ │ │ ║                            ║ │
│ ╚════════════════════════════╝ │ │ ╚════════════════════════════╝ │ │ ╚════════════════════════════╝ │
│ FALHA (mp4 e webp falharam)    │ │ REDUCED MOTION                 │ │ OFFLINE SEM CACHE              │
└────────────────────────────────┘ └────────────────────────────────┘ └────────────────────────────────┘
┌────────────────────────────────┐
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐│
│   🎬 capa YouTube + [▶]        ││  SEM MÍDIA APROVADA → componente atual, sem mudança alguma
│   "Toca aqui no app · usa dados"│  (ou "Demonstração em vídeo em produção…" quando nem YouTube há)
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘│
└────────────────────────────────┘
Em todos os casos as instruções em texto continuam abaixo; o registro de séries, o timer e a navegação não mudam.
```
