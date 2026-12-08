# Licenças da mídia usada no protótipo

Este protótipo é **somente demonstração de interface**. A mídia aqui não é a animação final do Coach EDN.

## free-exercise-db (yuhonas)

- Repositório: https://github.com/yuhonas/free-exercise-db
- Licença: **Unlicense** (domínio público). Confirmada em 2026-12-08 lendo `LICENSE.md` na raiz do repositório
  ("This is free and unencumbered software released into the public domain…") e o selo "License: Unlicense" no `README.md`.
  Cópia integral em `media/free-exercise-db/LICENSE-free-exercise-db.md`.
- Observação do próprio README: os dados e imagens vêm do projeto `wrkout/exercises.json`, reestruturados pelo autor.
  A Unlicense não exige atribuição; ainda assim creditamos a fonte no rodapé do protótipo.
- Arquivos baixados (2 quadros JPEG por exercício, 850×567), via URL raw `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/<id>/{0,1}.jpg`:

| Pasta em `media/free-exercise-db/` | Nome no protótipo | Nome original |
|---|---|---|
| `Barbell_Bench_Press_-_Medium_Grip/` | Supino Reto (barra) | Barbell Bench Press - Medium Grip |
| `Dumbbell_Bench_Press/` | Supino Reto com Halteres | Dumbbell Bench Press |
| `Barbell_Squat/` | Agachamento Livre | Barbell Squat |
| `Bent_Over_Barbell_Row/` | Remada Curvada | Bent Over Barbell Row |
| `Barbell_Curl/` | Rosca Direta | Barbell Curl |
| `Side_Lateral_Raise/` | Elevação Lateral | Side Lateral Raise |
| `Wide-Grip_Lat_Pulldown/` | Puxada Aberta | Wide-Grip Lat Pulldown |
| `Dumbbell_Shoulder_Press/` | Desenvolvimento com Halteres | Dumbbell Shoulder Press |

- Tratamento: os arquivos são dados não confiáveis baixados de terceiros. São servidos apenas como `<img>`; nada deles é executado.
- O "loop" é um crossfade/ping-pong entre os dois quadros feito em CSS/JS no protótipo. Não existe vídeo nem GIF aqui.

## Everkinetic (CC-BY-SA 4.0)

Não utilizado nesta versão do protótipo (as fotos do free-exercise-db bastaram para os 8 exercícios). Se SVGs do Everkinetic
forem usados no futuro: atribuição obrigatória "Everkinetic — CC BY-SA 4.0" visível no app e share-alike das derivações.

## O que NÃO foi usado (por decisão)

- GIFs do ExerciseDB / RapidAPI (termos de uso restritivos).
- Qualquer mídia do MuscleWiki, Hevy ou Strong (proprietária).
- Miniaturas ou vídeos do YouTube (o protótipo só desenha um placeholder do estado atual, sem carregar nada do YouTube).

## Ícones e tipografia

Caracteres Unicode e fonte do sistema. Sem bibliotecas externas, sem build, sem requisições de rede.
