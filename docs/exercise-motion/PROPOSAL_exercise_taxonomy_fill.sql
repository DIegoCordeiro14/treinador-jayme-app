-- ============================================================================
-- PROPOSTA (NÃO APLICAR POR MCP) — Coach EDN · Fase 24 · Etapa 0
-- Preenchimento de taxonomia em public.exercises: movement_pattern, functional_family,
-- primary_muscles, secondary_muscles — hoje NULL nos 134 exercícios.
--
-- GERADO por scripts/exercise-motion/gen-taxonomy-sql.ts a partir de
-- docs/exercise-motion/01a-TAXONOMY-FILL.csv (edite o CSV e regenere; não edite este arquivo à mão).
--
-- Como aplicar: o dono do produto cola no SQL Editor do Supabase e executa (como os outros PROPOSAL_*.sql).
-- Efeito no app: NENHUM hoje. Nenhum código em src/ lê estas colunas (grep 2026-12-08); os motores
-- continuam classificando pelo nome (classifyPattern/functionalFamily). As colunas passam a existir
-- como dado explícito para a Fase 24 (músculos no player) e para a futura troca da heurística por dado.
--
-- Garantias: só UPDATE por id com guarda "and name = …" (id trocado → 0 linhas, nunca linha errada);
-- nenhum rename, nenhum id, equipment ou muscle_group alterado; reversível (bloco no fim).
--
-- Fonte dos metadados (119 exercícios casados no doc 05): MoveKit Exercise Database, CC-BY-4.0,
-- https://huggingface.co/datasets/movekit/exercise-database (data/exercises.csv, 697 linhas, lido 2026-12-08).
-- Atribuição: "Metadados derivados de MoveKit Exercise Database, CC-BY-4.0,
-- https://huggingface.co/datasets/movekit/exercise-database". O MoveKit descreve músculos de forma grossa
-- (Shoulders, Back, Core); a tradução para PT-BR refinou pelo nome do exercício (deltoide anterior ×
-- posterior, grande dorsal × romboides etc.). 15 exercícios sem item MoveKit foram classificados
-- manualmente (fonte = manual) e marcados confiança "media" para revisão do treinador.
--
-- Vocabulário movement_pattern (união de Pattern em movement-pattern-engine.ts e MovementPattern em
-- exercise-rotation-engine.ts): squat | hinge | lunge | horizontal_push | vertical_push | horizontal_pull | vertical_pull | unilateral | stability | isolation | other.
-- Vocabulário functional_family (FAMILY_RULES de exercise-rotation-engine.ts; fallback = padrão):
--   knee_extension | knee_flexion | hip_abduction | hip_adduction | ankle_plantar_flexion | wrist | elbow_flexion_pronated | elbow_flexion | hip_extension_isolated | elbow_extension | shoulder_abduction | shoulder_flexion | scapular_rear_delt | scapular_elevation | horizontal_adduction | shoulder_extension_lat | core | spinal_extension | hip_extension_bridge | hinge_posterior | hinge_deadlift | conditioning | squat_sumo.
-- Duas correções deliberadas em relação à heurística de nome do motor: "Tríceps Coice" é elbow_extension
-- (a regra "coice" do motor casaria hip_extension_isolated) e "Panturrilha no Leg Press" é isolation.
-- Músculos canônicos (PT-BR, minúsculas): peitoral maior, deltoide anterior, deltoide lateral, deltoide posterior, manguito rotador, tríceps braquial, bíceps braquial, braquial, braquiorradial, flexores do antebraço, extensores do antebraço, grande dorsal, redondo maior, romboides, trapézio, elevador da escápula, eretores da espinha, reto abdominal, oblíquos, transverso do abdome, flexores do quadril, glúteo máximo, glúteo médio, glúteo mínimo, quadríceps, isquiotibiais, adutores, gastrocnêmio, sóleo, tibial anterior.
--
-- Totais: 134 exercícios · fonte movekit=95, manual=15, movekit+manual=24 ·
-- confiança alta=96, media=38.
-- ============================================================================

-- ---------- Seção 1 · Preenchimento (134 UPDATEs) ------------------------------------------
begin;

update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['reto abdominal']::text[], secondary_muscles = '{}'::text[]
  where id = '8824120c-333f-41bf-9170-a6ace45f8823' and name = 'Abdominal Crunch'; -- movekit/alta · MoveKit: Crunches
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['reto abdominal']::text[], secondary_muscles = array['oblíquos', 'flexores do quadril']::text[]
  where id = 'e40c40d0-017c-421d-bb1c-c28733b9c9ca' and name = 'Abdominal infra na máquina'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['reto abdominal']::text[], secondary_muscles = '{}'::text[]
  where id = '622a5215-61b2-407d-bcbd-6d42aed0a377' and name = 'Abdominal na Máquina'; -- movekit/alta · MoveKit: Machine Crunch
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['reto abdominal']::text[], secondary_muscles = '{}'::text[]
  where id = '0b2b534d-e9fc-441f-a3a6-29745ce18ec4' and name = 'Abdominal na Polia'; -- movekit/alta · MoveKit: Kneeling Cable Crunch
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['oblíquos']::text[], secondary_muscles = array['reto abdominal']::text[]
  where id = 'c8294a95-adcc-4720-b062-a9b91deffa6b' and name = 'Abdominal Oblíquo'; -- movekit+manual/media · MoveKit: Bicycle Crunches
update public.exercises set movement_pattern = 'isolation', functional_family = 'hip_abduction', primary_muscles = array['glúteo médio', 'glúteo mínimo']::text[], secondary_muscles = array['reto abdominal']::text[]
  where id = 'add69208-b641-4184-827f-fec4308baace' and name = 'Abdução de Quadril na Máquina'; -- movekit/alta · MoveKit: Machine Hip Abduction
update public.exercises set movement_pattern = 'isolation', functional_family = 'hip_abduction', primary_muscles = array['glúteo médio', 'glúteo mínimo']::text[], secondary_muscles = array['reto abdominal', 'quadríceps']::text[]
  where id = 'e9e301be-93be-401f-b251-474f03337671' and name = 'Abdução de quadril na polia'; -- movekit/alta · MoveKit: Standing Cable Hip Abduction
update public.exercises set movement_pattern = 'lunge', functional_family = 'lunge', primary_muscles = array['glúteo máximo', 'quadríceps']::text[], secondary_muscles = '{}'::text[]
  where id = 'cc830a2d-4f75-4df1-b4b8-f03f7bee5891' and name = 'Afundo / Avanço'; -- movekit/media · MoveKit: Dumbbell Alternating Forward Lunge
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps']::text[], secondary_muscles = array['glúteo máximo', 'isquiotibiais']::text[]
  where id = 'c56b11d4-aead-4f59-a405-a1ed779b7590' and name = 'Agachamento'; -- movekit/alta · MoveKit: Barbell Squat
update public.exercises set movement_pattern = 'lunge', functional_family = 'lunge', primary_muscles = array['glúteo máximo', 'quadríceps']::text[], secondary_muscles = '{}'::text[]
  where id = '18f89c5a-0a3a-4b14-accb-4cc2b3061c8c' and name = 'Agachamento Búlgaro'; -- movekit/alta · MoveKit: Dumbbell Bulgarian Split Squat
update public.exercises set movement_pattern = 'lunge', functional_family = 'lunge', primary_muscles = array['quadríceps', 'glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'adutores', 'gastrocnêmio', 'sóleo', 'reto abdominal']::text[]
  where id = '57269e6c-131b-4ae9-b697-f52646d518e6' and name = 'Agachamento búlgaro no smith'; -- movekit/alta · MoveKit: Smith Machine Bulgarian Split Squat (rear foot on bench)
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps']::text[], secondary_muscles = array['glúteo máximo', 'isquiotibiais', 'reto abdominal', 'gastrocnêmio', 'sóleo', 'adutores']::text[]
  where id = '907dd188-d2a2-4eda-859c-9c48300194ed' and name = 'Agachamento Goblet'; -- movekit/alta · MoveKit: Kettlebell Goblet Squat
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps']::text[], secondary_muscles = array['glúteo máximo', 'isquiotibiais', 'gastrocnêmio', 'sóleo', 'reto abdominal', 'adutores']::text[]
  where id = 'b7dea55e-325c-47ce-a42b-3ea8188f77f1' and name = 'Agachamento hack'; -- movekit/alta · MoveKit: Machine Hack Squat
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps']::text[], secondary_muscles = array['glúteo máximo', 'isquiotibiais', 'reto abdominal', 'gastrocnêmio', 'sóleo']::text[]
  where id = 'db3bce5f-9c7f-41b7-bd4a-77e925decbb2' and name = 'Agachamento no Smith Machine'; -- movekit/alta · MoveKit: Smith Machine Squat
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps']::text[], secondary_muscles = array['glúteo máximo', 'isquiotibiais', 'reto abdominal']::text[]
  where id = 'dc7319da-9f6e-4c39-bba0-fa6bed54f79c' and name = 'Agachamento pendular na máquina'; -- movekit/alta · MoveKit: Pendulum Squat
update public.exercises set movement_pattern = 'squat', functional_family = 'squat_sumo', primary_muscles = array['glúteo máximo', 'quadríceps', 'adutores']::text[], secondary_muscles = array['isquiotibiais', 'eretores da espinha']::text[]
  where id = '47f5fd03-b25b-4e72-bde3-8d9e42746f20' and name = 'Agachamento Sumô'; -- manual/media
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal', 'redondo maior']::text[], secondary_muscles = array['bíceps braquial', 'trapézio']::text[]
  where id = '024a1499-6c77-4a3c-8181-481faf5c7217' and name = 'Barra Fixa'; -- movekit/alta · MoveKit: Pull Ups
update public.exercises set movement_pattern = 'other', functional_family = 'conditioning', primary_muscles = array['quadríceps', 'peitoral maior', 'reto abdominal']::text[], secondary_muscles = array['glúteo máximo', 'tríceps braquial', 'deltoide anterior']::text[]
  where id = '0f618371-f034-4d1b-81f1-34539ae0f32a' and name = 'Burpee'; -- movekit+manual/alta · MoveKit: Burpee
update public.exercises set movement_pattern = 'isolation', functional_family = 'hip_abduction', primary_muscles = array['glúteo médio', 'glúteo mínimo']::text[], secondary_muscles = array['reto abdominal']::text[]
  where id = '93b4ac20-b6e2-4bd2-9c3a-0246bc62c186' and name = 'Cadeira abdutora'; -- movekit/alta · MoveKit: Machine Hip Abduction
update public.exercises set movement_pattern = 'isolation', functional_family = 'hip_adduction', primary_muscles = array['adutores']::text[], secondary_muscles = '{}'::text[]
  where id = '6f0e8b70-34e7-47d2-99a7-ac252947ee90' and name = 'Cadeira Adutora'; -- movekit/alta · MoveKit: Machine Hip Adduction
update public.exercises set movement_pattern = 'isolation', functional_family = 'knee_extension', primary_muscles = array['quadríceps']::text[], secondary_muscles = '{}'::text[]
  where id = 'e9ba9622-1861-4e8c-91ce-f21f0ae53724' and name = 'Cadeira Extensora'; -- movekit/alta · MoveKit: Machine Leg Extension
update public.exercises set movement_pattern = 'isolation', functional_family = 'knee_flexion', primary_muscles = array['isquiotibiais']::text[], secondary_muscles = array['gastrocnêmio', 'sóleo']::text[]
  where id = 'fc0e0cb2-a810-4b6e-a1f2-f1393102d2ff' and name = 'Cadeira Flexora'; -- movekit/alta · MoveKit: Seated Leg Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'knee_flexion', primary_muscles = array['isquiotibiais']::text[], secondary_muscles = array['gastrocnêmio']::text[]
  where id = 'a8b6ea73-f26e-40e2-a030-ce2b635322a8' and name = 'Cadeira flexora unilateral'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'hip_extension_isolated', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais']::text[]
  where id = '0de6093a-0c22-47ab-af65-795e193e0b69' and name = 'Coice de glúteo na polia'; -- movekit/alta · MoveKit: Cable Kickback
update public.exercises set movement_pattern = 'isolation', functional_family = 'horizontal_adduction', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior']::text[]
  where id = 'ea408309-a0c3-416d-9bb8-c4f927d747fd' and name = 'Crossover'; -- movekit/alta · MoveKit: Cable Pec Fly
update public.exercises set movement_pattern = 'isolation', functional_family = 'horizontal_adduction', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior']::text[]
  where id = '3abda4f1-5e4c-4dff-a679-3ecf6d29bbdf' and name = 'Crossover alto (polia)'; -- movekit/alta · MoveKit: Cable High-to-Low Fly
update public.exercises set movement_pattern = 'isolation', functional_family = 'horizontal_adduction', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior']::text[]
  where id = '3a5237a3-db57-466c-8e3e-609af1ae6543' and name = 'Crossover baixo (polia)'; -- movekit/alta · MoveKit: Cable Low-to-High Fly
update public.exercises set movement_pattern = 'isolation', functional_family = 'horizontal_adduction', primary_muscles = array['peitoral maior']::text[], secondary_muscles = '{}'::text[]
  where id = '2413fc8c-ed5c-4df5-a73f-31f47ffb5039' and name = 'Crucifixo'; -- movekit/alta · MoveKit: Dumbbell Chest Fly
update public.exercises set movement_pattern = 'isolation', functional_family = 'scapular_rear_delt', primary_muscles = array['deltoide posterior']::text[], secondary_muscles = array['romboides', 'trapézio']::text[]
  where id = 'f68c95f0-85ac-40c1-8c81-4a05dbd8184e' and name = 'Crucifixo Inverso'; -- movekit+manual/media · MoveKit: Dumbbell Rear Delt Fly
update public.exercises set movement_pattern = 'isolation', functional_family = 'scapular_rear_delt', primary_muscles = array['deltoide posterior']::text[], secondary_muscles = array['romboides', 'trapézio']::text[]
  where id = '91188e03-e41b-4208-95ac-85d6d2d3eed2' and name = 'Crucifixo inverso na polia'; -- movekit+manual/alta · MoveKit: Cable Rear Delt Fly (crossover, shoulder height)
update public.exercises set movement_pattern = 'vertical_push', functional_family = 'vertical_push', primary_muscles = array['deltoide anterior', 'deltoide lateral']::text[], secondary_muscles = array['tríceps braquial', 'trapézio', 'reto abdominal']::text[]
  where id = '84e622bc-7060-4b6e-b358-73db8809ec3f' and name = 'Desenvolvimento Arnold'; -- movekit/alta · MoveKit: Arnold Press
update public.exercises set movement_pattern = 'vertical_push', functional_family = 'vertical_push', primary_muscles = array['deltoide anterior', 'deltoide lateral']::text[], secondary_muscles = array['tríceps braquial']::text[]
  where id = 'e58bc9af-8f6e-4c23-8587-f9f5b6cb439c' and name = 'Desenvolvimento com Barra'; -- movekit/media · MoveKit: Barbell Overhead Press
update public.exercises set movement_pattern = 'vertical_push', functional_family = 'vertical_push', primary_muscles = array['deltoide anterior', 'deltoide lateral']::text[], secondary_muscles = array['tríceps braquial']::text[]
  where id = 'dcd9f0ae-4b6e-4fce-9568-0472fd9a51b7' and name = 'Desenvolvimento com Halteres'; -- movekit/media · MoveKit: Dumbbell Seated Overhead Press
update public.exercises set movement_pattern = 'vertical_push', functional_family = 'vertical_push', primary_muscles = array['deltoide anterior', 'deltoide lateral']::text[], secondary_muscles = array['tríceps braquial']::text[]
  where id = '1722b7f6-66a7-42c8-8742-4f4a3ffd7729' and name = 'Desenvolvimento na Máquina'; -- movekit/alta · MoveKit: Selectorized Overhead Press Machine
update public.exercises set movement_pattern = 'vertical_push', functional_family = 'vertical_push', primary_muscles = array['deltoide anterior', 'deltoide lateral']::text[], secondary_muscles = array['tríceps braquial', 'reto abdominal']::text[]
  where id = '33ab2c84-5114-4008-82f0-be4a98c26735' and name = 'Desenvolvimento no smith'; -- movekit/media · MoveKit: Smith Machine Seated Overhead Press
update public.exercises set movement_pattern = 'vertical_push', functional_family = 'vertical_push', primary_muscles = array['deltoide anterior', 'deltoide lateral']::text[], secondary_muscles = array['tríceps braquial', 'reto abdominal']::text[]
  where id = '3bae3b7d-1d5f-4dee-ae0f-b89e767341c0' and name = 'Desenvolvimento no Smith Machine'; -- movekit/media · MoveKit: Smith Machine Seated Overhead Press
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['reto abdominal', 'flexores do quadril']::text[], secondary_muscles = array['oblíquos']::text[]
  where id = '116d6c2a-ac82-41e6-bcde-ceb5ad329b28' and name = 'Elevação de Pernas'; -- movekit+manual/media · MoveKit: Lying Leg Raise, straight legs
update public.exercises set movement_pattern = 'isolation', functional_family = 'shoulder_flexion', primary_muscles = array['deltoide anterior']::text[], secondary_muscles = '{}'::text[]
  where id = '0cd3e76a-755d-402c-ac37-339e92ca4506' and name = 'Elevação Frontal'; -- movekit/alta · MoveKit: Dumbbell Front Raise
update public.exercises set movement_pattern = 'isolation', functional_family = 'shoulder_flexion', primary_muscles = array['deltoide anterior']::text[], secondary_muscles = array['trapézio', 'reto abdominal']::text[]
  where id = 'cf511a07-e257-4b7f-899e-8b7d54732168' and name = 'Elevação frontal na polia'; -- movekit/alta · MoveKit: Cable Front Raise
update public.exercises set movement_pattern = 'isolation', functional_family = 'shoulder_abduction', primary_muscles = array['deltoide lateral']::text[], secondary_muscles = '{}'::text[]
  where id = '236af807-2e95-4f71-85e6-b2cd3f4c1a47' and name = 'Elevação Lateral'; -- movekit/alta · MoveKit: Dumbbell Lateral Raise
update public.exercises set movement_pattern = 'isolation', functional_family = 'shoulder_abduction', primary_muscles = array['deltoide lateral']::text[], secondary_muscles = '{}'::text[]
  where id = '2c13229e-a230-41f4-8b4a-e89561b2eb84' and name = 'Elevação Lateral na Máquina'; -- movekit/alta · MoveKit: Machine Lateral Raise
update public.exercises set movement_pattern = 'isolation', functional_family = 'shoulder_abduction', primary_muscles = array['deltoide lateral']::text[], secondary_muscles = array['trapézio', 'reto abdominal']::text[]
  where id = '8030fa7d-dc48-4f0b-bc67-225c295ff497' and name = 'Elevação Lateral na Polia'; -- movekit/media · MoveKit: Cable Low Single Arm Lateral Raise
update public.exercises set movement_pattern = 'hinge', functional_family = 'hip_extension_bridge', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'reto abdominal']::text[]
  where id = 'bef56adf-ce8a-4fd1-9081-0a5829e81ff2' and name = 'Elevação Pélvica'; -- movekit/alta · MoveKit: Glute Bridge
update public.exercises set movement_pattern = 'hinge', functional_family = 'hip_extension_bridge', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'adutores', 'reto abdominal']::text[]
  where id = '9c5e78d8-e05b-4c5e-be06-4b350d88074a' and name = 'Elevação Pélvica na Máquina'; -- movekit/alta · MoveKit: Machine Hip Thrust
update public.exercises set movement_pattern = 'hinge', functional_family = 'hip_extension_bridge', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'reto abdominal']::text[]
  where id = '175d0a49-2059-4686-9266-cbac858b04dd' and name = 'Elevação pélvica no smith'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'scapular_elevation', primary_muscles = array['trapézio']::text[], secondary_muscles = array['romboides', 'elevador da escápula']::text[]
  where id = '7e96b531-7bfa-41cd-89a3-59610402a6b3' and name = 'Encolhimento na Máquina'; -- movekit+manual/media · MoveKit: Shrug on a standing calf raise machine
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'scapular_rear_delt', primary_muscles = array['deltoide posterior', 'romboides']::text[], secondary_muscles = array['trapézio', 'manguito rotador']::text[]
  where id = '1fccd2ea-111b-4ef2-ad55-1ceafbc09843' and name = 'Face Pull'; -- movekit+manual/alta · MoveKit: Cable Rope Face Pulls
update public.exercises set movement_pattern = 'other', functional_family = 'conditioning', primary_muscles = array['flexores do antebraço', 'trapézio']::text[], secondary_muscles = array['deltoide lateral', 'reto abdominal', 'oblíquos']::text[]
  where id = '185dcdda-0d55-4c56-8537-8dff2476baad' and name = 'Farmer''s Walk'; -- movekit+manual/alta · MoveKit: Dumbbell Farmer Carry
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior', 'tríceps braquial']::text[]
  where id = 'cf9c707f-e225-4cec-bcc9-c9e4e8a850ba' and name = 'Flexão de Braço'; -- movekit/alta · MoveKit: Push Up
update public.exercises set movement_pattern = 'isolation', functional_family = 'hip_extension_isolated', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais']::text[]
  where id = '6103732f-97a4-4493-a7cb-a6596453c978' and name = 'Glúteo Coice na Máquina'; -- movekit/alta · MoveKit: Glute Kickback Machine
update public.exercises set movement_pattern = 'isolation', functional_family = 'hip_extension_isolated', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais']::text[]
  where id = '6689d63c-891b-42ec-9e93-62f67e779d4a' and name = 'Glúteo no Cabo (Kickback)'; -- movekit/alta · MoveKit: Cable Kickback
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps']::text[], secondary_muscles = array['glúteo máximo', 'isquiotibiais', 'gastrocnêmio', 'sóleo', 'reto abdominal', 'adutores']::text[]
  where id = 'b258070e-51ed-4d8e-aef3-eee85aedd738' and name = 'Hack Squat'; -- movekit/alta · MoveKit: Machine Hack Squat
update public.exercises set movement_pattern = 'hinge', functional_family = 'hip_extension_bridge', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'reto abdominal']::text[]
  where id = '7bcfeecd-be39-4a02-85be-13519856c39a' and name = 'Hip Thrust com Barra'; -- movekit/alta · MoveKit: Barbell Hip Thrust
update public.exercises set movement_pattern = 'hinge', functional_family = 'hip_extension_bridge', primary_muscles = array['glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'reto abdominal']::text[]
  where id = 'e629b518-83b1-46ec-886d-af9061b61631' and name = 'Hip Thrust com Halter'; -- manual/media
update public.exercises set movement_pattern = 'hinge', functional_family = 'spinal_extension', primary_muscles = array['eretores da espinha']::text[], secondary_muscles = array['glúteo máximo', 'isquiotibiais']::text[]
  where id = 'ed7e7ce2-2282-4f4d-8c49-402b7832829e' and name = 'Hiperextensão Lombar'; -- movekit+manual/alta · MoveKit: Back Extension
update public.exercises set movement_pattern = 'hinge', functional_family = 'conditioning', primary_muscles = array['glúteo máximo', 'isquiotibiais']::text[], secondary_muscles = array['eretores da espinha', 'reto abdominal', 'deltoide anterior']::text[]
  where id = 'f4e37418-153c-4b52-8e93-8642b03159bc' and name = 'Kettlebell Swing'; -- movekit+manual/alta · MoveKit: Kettlebell Swing
update public.exercises set movement_pattern = 'isolation', functional_family = 'knee_flexion', primary_muscles = array['isquiotibiais']::text[], secondary_muscles = array['gastrocnêmio']::text[]
  where id = '34488fc2-8f09-490a-a6ee-5bbc6359ee3c' and name = 'Leg Curl em Pé'; -- manual/media
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['glúteo máximo', 'quadríceps']::text[], secondary_muscles = '{}'::text[]
  where id = '81fac868-6f59-4b20-b28c-32f38595011c' and name = 'Leg Press 45°'; -- movekit/alta · MoveKit: Machine Leg Press
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps', 'glúteo máximo']::text[], secondary_muscles = '{}'::text[]
  where id = '8875c0df-779e-43a8-883d-df837277890d' and name = 'Leg Press Horizontal'; -- movekit/alta · MoveKit: Machine Horizontal Leg Press
update public.exercises set movement_pattern = 'squat', functional_family = 'squat', primary_muscles = array['quadríceps', 'glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'gastrocnêmio']::text[]
  where id = 'cdb86b25-06d0-4f86-a691-3f8f8131482f' and name = 'Leg press unilateral'; -- movekit+manual/alta · MoveKit: Single-Leg 45° Leg Press
update public.exercises set movement_pattern = 'hinge', functional_family = 'hinge_deadlift', primary_muscles = array['glúteo máximo', 'isquiotibiais', 'eretores da espinha']::text[], secondary_muscles = array['quadríceps', 'trapézio', 'flexores do antebraço', 'reto abdominal']::text[]
  where id = '7e9453ac-70e8-4c9c-9d39-37330c8e94f6' and name = 'Levantamento Terra'; -- movekit+manual/alta · MoveKit: Barbell Deadlift
update public.exercises set movement_pattern = 'hinge', functional_family = 'hinge_posterior', primary_muscles = array['isquiotibiais', 'glúteo máximo']::text[], secondary_muscles = array['eretores da espinha', 'trapézio', 'flexores do antebraço']::text[]
  where id = '5586c5ab-3676-4579-94c6-325ef0cb6070' and name = 'Levantamento Terra Romeno'; -- movekit+manual/alta · MoveKit: Barbell Romanian Deadlift
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'elbow_extension', primary_muscles = array['peitoral maior', 'tríceps braquial']::text[], secondary_muscles = array['deltoide anterior']::text[]
  where id = 'ed1739b3-6cb0-430a-aaa1-1c8a08182ef0' and name = 'Mergulho nas Paralelas'; -- movekit+manual/alta · MoveKit: Parallel Bar Dips
update public.exercises set movement_pattern = 'isolation', functional_family = 'knee_flexion', primary_muscles = array['isquiotibiais']::text[], secondary_muscles = array['gastrocnêmio', 'sóleo', 'glúteo máximo']::text[]
  where id = '25a95240-0e7e-4929-b205-f034103bf8be' and name = 'Mesa Flexora'; -- movekit/alta · MoveKit: Lying Leg Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['oblíquos']::text[], secondary_muscles = array['reto abdominal']::text[]
  where id = '028dddc2-18ad-4055-97fe-aee1b773c6fa' and name = 'Oblíquo na Polia'; -- movekit+manual/media · MoveKit: Cable Wood Chopper
update public.exercises set movement_pattern = 'isolation', functional_family = 'ankle_plantar_flexion', primary_muscles = array['gastrocnêmio', 'sóleo']::text[], secondary_muscles = '{}'::text[]
  where id = '5e14db5e-a599-4fd6-8400-57435a9a692e' and name = 'Panturrilha em Pé'; -- movekit/alta · MoveKit: Standing Calf Raise (Machine)
update public.exercises set movement_pattern = 'isolation', functional_family = 'ankle_plantar_flexion', primary_muscles = array['gastrocnêmio', 'sóleo']::text[], secondary_muscles = '{}'::text[]
  where id = 'e97a2857-2b53-4afa-b61c-adf66a654fcc' and name = 'Panturrilha em Pé com Halteres'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'ankle_plantar_flexion', primary_muscles = array['gastrocnêmio', 'sóleo']::text[], secondary_muscles = '{}'::text[]
  where id = '67d8cac2-bc86-4ba7-8465-b44b31b17875' and name = 'Panturrilha no Leg Press'; -- movekit/alta · MoveKit: Leg Press Calf Raise
update public.exercises set movement_pattern = 'isolation', functional_family = 'ankle_plantar_flexion', primary_muscles = array['gastrocnêmio', 'sóleo']::text[], secondary_muscles = '{}'::text[]
  where id = '48394c94-de6f-4d15-8b29-00826c277e88' and name = 'Panturrilha no smith'; -- movekit/alta · MoveKit: Smith Machine Calf Raise
update public.exercises set movement_pattern = 'isolation', functional_family = 'ankle_plantar_flexion', primary_muscles = array['sóleo', 'gastrocnêmio']::text[], secondary_muscles = '{}'::text[]
  where id = '51bd7d60-8a24-4191-adf2-ea5b6e4186f7' and name = 'Panturrilha Sentado'; -- movekit/alta · MoveKit: Machine Seated Calf Raise
update public.exercises set movement_pattern = 'isolation', functional_family = 'ankle_plantar_flexion', primary_muscles = array['gastrocnêmio', 'sóleo']::text[], secondary_muscles = '{}'::text[]
  where id = 'b8daabae-34e4-402d-9a17-67b8c50e1c44' and name = 'Panturrilha Unilateral'; -- movekit/media · MoveKit: Single-Leg Standing Calf Raise
update public.exercises set movement_pattern = 'lunge', functional_family = 'lunge', primary_muscles = array['quadríceps', 'glúteo máximo']::text[], secondary_muscles = array['isquiotibiais', 'adutores']::text[]
  where id = '8a476487-ffb4-4e7e-b197-c026fcfa3a61' and name = 'Passada no smith'; -- manual/media
update public.exercises set movement_pattern = 'stability', functional_family = 'core', primary_muscles = array['reto abdominal', 'oblíquos']::text[], secondary_muscles = array['transverso do abdome', 'deltoide anterior', 'glúteo máximo']::text[]
  where id = '49febb82-04fd-413d-a3f7-1f02a194f94a' and name = 'Prancha'; -- movekit+manual/alta · MoveKit: Front Plank on Elbows
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal']::text[], secondary_muscles = array['redondo maior', 'tríceps braquial', 'deltoide posterior']::text[]
  where id = 'a837fc45-3fcb-4c64-b8fc-04a4c9f6ee49' and name = 'Pull down na corda'; -- movekit+manual/media · MoveKit: Straight Arm Rope Pulldown (Light)
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'shoulder_extension_lat', primary_muscles = array['grande dorsal']::text[], secondary_muscles = array['peitoral maior', 'tríceps braquial', 'redondo maior']::text[]
  where id = 'f82c8ade-98db-4cf7-a125-4d6e2aaa6629' and name = 'Pullover na Máquina'; -- movekit+manual/alta · MoveKit: Machine Lat Pullover
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal', 'redondo maior']::text[], secondary_muscles = array['bíceps braquial', 'deltoide anterior', 'trapézio', 'reto abdominal', 'flexores do antebraço']::text[]
  where id = '32f18598-589e-4893-8140-787bb861b91b' and name = 'Puxada Aberta'; -- movekit/alta · MoveKit: Wide-Grip Lat Pulldown
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal', 'redondo maior']::text[], secondary_muscles = array['bíceps braquial', 'braquial', 'trapézio', 'deltoide anterior']::text[]
  where id = '7d87cc5e-6691-420e-b051-a0400ffe8e12' and name = 'Puxada com triângulo (pegada neutra)'; -- movekit/alta · MoveKit: Neutral-Grip Lat Pulldown
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal', 'redondo maior']::text[], secondary_muscles = array['bíceps braquial', 'trapézio', 'deltoide anterior', 'reto abdominal', 'flexores do antebraço']::text[]
  where id = '8e09f8be-ecb8-47f2-9b6a-ee9b0b658886' and name = 'Puxada Frontal'; -- movekit/alta · MoveKit: Lat Pulldown
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal', 'redondo maior']::text[], secondary_muscles = array['bíceps braquial', 'deltoide anterior']::text[]
  where id = '4e4cc721-84b8-4672-9302-288235ffffa1' and name = 'Puxada na Máquina Convergente'; -- movekit/media · MoveKit: Lever Lateral Wide Pulldown
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal', 'redondo maior']::text[], secondary_muscles = array['deltoide anterior', 'bíceps braquial', 'braquial', 'trapézio']::text[]
  where id = '21e7b407-79e5-41c5-9d2f-a58a8a65c200' and name = 'Puxada neutra na máquina'; -- movekit/media · MoveKit: Hammer Strength High Row
update public.exercises set movement_pattern = 'vertical_pull', functional_family = 'vertical_pull', primary_muscles = array['grande dorsal', 'redondo maior']::text[], secondary_muscles = array['bíceps braquial', 'trapézio', 'romboides']::text[]
  where id = '725a8c87-9d3e-4036-b2c7-cc21ca44625a' and name = 'Puxada Supinada'; -- manual/media
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'scapular_rear_delt', primary_muscles = array['trapézio', 'deltoide lateral']::text[], secondary_muscles = array['bíceps braquial', 'deltoide posterior']::text[]
  where id = 'b1103268-ebdd-4436-a38f-bb1784c7cd17' and name = 'Remada alta na polia'; -- movekit+manual/alta · MoveKit: Cable Upright Row
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = array['deltoide anterior', 'bíceps braquial']::text[]
  where id = '00b03d5d-c9f2-4599-9b57-e1fe9a839dc8' and name = 'Remada Baixa Articulada'; -- movekit/media · MoveKit: Hammer Strength Iso-Lateral Row
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = array['bíceps braquial']::text[]
  where id = '5a5fe25e-9a3f-4bca-821e-c3ced0af6b12' and name = 'Remada Baixa na Polia'; -- movekit/alta · MoveKit: Machine Seated Cable Row
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = '{}'::text[]
  where id = 'a0bce9c9-a022-4e6a-ba68-93d27871c130' and name = 'Remada cavalinho (T-bar)'; -- movekit/alta · MoveKit: Machine Plate Loaded T Bar Row
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = array['bíceps braquial']::text[]
  where id = 'e667b281-998c-4d96-833f-0f3d8a21f33b' and name = 'Remada Cavalinho / Remada T'; -- movekit/alta · MoveKit: Landmine T Bar Rows
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = array['bíceps braquial']::text[]
  where id = '0ce70eee-73ad-4ef6-b9dd-fe754c4d3872' and name = 'Remada Curvada'; -- movekit/alta · MoveKit: Barbell Bent Over Row
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = array['bíceps braquial', 'deltoide anterior']::text[]
  where id = 'e971e042-dd60-47b8-bd91-18d23fa2eab2' and name = 'Remada Sentada na Máquina'; -- movekit/media · MoveKit: Machine Neutral Row
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = array['bíceps braquial']::text[]
  where id = '1ce6ff98-ccef-414d-b930-cd9f99c8d04b' and name = 'Remada Unilateral com Halter'; -- movekit/alta · MoveKit: Dumbbell Single Arm Row
update public.exercises set movement_pattern = 'horizontal_pull', functional_family = 'horizontal_pull', primary_muscles = array['grande dorsal', 'romboides', 'trapézio']::text[], secondary_muscles = array['bíceps braquial', 'deltoide anterior']::text[]
  where id = '4f730907-1aec-4944-a962-1e30b047ce2f' and name = 'Remada unilateral na máquina'; -- movekit/alta · MoveKit: Single-Arm Hammer Strength Iso-Lateral Row
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['reto abdominal']::text[], secondary_muscles = array['oblíquos', 'grande dorsal', 'tríceps braquial']::text[]
  where id = 'dad01d73-16d9-480b-b4a2-40c07b73b9cb' and name = 'Roda Abdominal'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = '7d641048-2ad8-4eec-a986-98e5f5a58d4c' and name = 'Rosca Alternada'; -- movekit/media · MoveKit: Dumbbell Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '472a4859-b1f5-4a1d-9f2c-b0532d87e740' and name = 'Rosca Concentrada'; -- movekit/alta · MoveKit: Dumbbell Concentration Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = array['braquial']::text[]
  where id = '1663d932-f23c-45ae-a845-6a2977c8e69c' and name = 'Rosca concentrada na polia'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'wrist', primary_muscles = array['flexores do antebraço']::text[], secondary_muscles = '{}'::text[]
  where id = '7cf0bc1d-a6c2-491f-b8b2-ccc4a46f5a74' and name = 'Rosca de Punho'; -- movekit/alta · MoveKit: Barbell Wrist Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'wrist', primary_muscles = array['flexores do antebraço']::text[], secondary_muscles = '{}'::text[]
  where id = 'd2deb415-d5b7-4230-96a2-10292395a525' and name = 'Rosca de punho na polia'; -- movekit/alta · MoveKit: Cable Wrist Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'wrist', primary_muscles = array['extensores do antebraço']::text[], secondary_muscles = '{}'::text[]
  where id = '68f4cc81-a4d7-4df6-9677-d92c4890b73b' and name = 'Rosca de Punho Reversa'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = '8603cfee-d55b-4f5a-933e-a4c183a7c6f8' and name = 'Rosca Direta'; -- movekit/alta · MoveKit: Barbell Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = '778ce37b-7495-4bad-8381-03780ff3db66' and name = 'Rosca Direta na Máquina'; -- movekit/media · MoveKit: Machine Preacher Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '7a6ea803-69b5-4c77-88f5-a699e5a6a130' and name = 'Rosca Inclinada'; -- movekit/alta · MoveKit: Dumbbell Incline Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion_pronated', primary_muscles = array['braquiorradial', 'extensores do antebraço']::text[], secondary_muscles = array['bíceps braquial', 'braquial']::text[]
  where id = '68c7ca0e-fb03-4ce3-ad19-0175d2b801a0' and name = 'Rosca Inversa'; -- movekit+manual/alta · MoveKit: Reverse Grip Barbell Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial', 'braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = 'd1da77ad-5eb3-4225-8efd-b6c6da6ff201' and name = 'Rosca Martelo'; -- movekit/alta · MoveKit: Dumbbell Hammer Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial', 'braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = 'a95aa760-46ca-4a3d-aac3-b3c9d36dff95' and name = 'Rosca martelo na corda'; -- movekit/alta · MoveKit: Cable Rope Hammer Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = 'd91d4bfc-ae7d-40b8-a475-22536644cf84' and name = 'Rosca na Polia'; -- movekit/alta · MoveKit: Cable Bar Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = '93c5a25a-5f3b-4c53-a41c-0131f938a498' and name = 'Rosca no cabo unilateral'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = 'b111b3fd-0285-40ae-9854-994e8054c29e' and name = 'Rosca Scott'; -- movekit/alta · MoveKit: Machine Preacher Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_flexion', primary_muscles = array['bíceps braquial']::text[], secondary_muscles = array['flexores do antebraço']::text[]
  where id = 'c8dd999d-05a2-4e10-88d1-ab418bdf76fc' and name = 'Rosca Scott na Máquina'; -- movekit/alta · MoveKit: Machine Preacher Curl
update public.exercises set movement_pattern = 'isolation', functional_family = 'core', primary_muscles = array['oblíquos']::text[], secondary_muscles = array['reto abdominal']::text[]
  where id = '035edcb4-88bc-4cf8-bf5e-04186041654e' and name = 'Rotação de tronco na máquina'; -- movekit+manual/alta · MoveKit: Selectorized Torso Rotation Machine
update public.exercises set movement_pattern = 'hinge', functional_family = 'hinge_posterior', primary_muscles = array['glúteo máximo', 'isquiotibiais']::text[], secondary_muscles = array['reto abdominal', 'eretores da espinha']::text[]
  where id = '15cb302d-5523-47a3-9944-815dced2a831' and name = 'Stiff'; -- movekit/alta · MoveKit: Barbell Stiff Leg Deadlifts
update public.exercises set movement_pattern = 'hinge', functional_family = 'hinge_posterior', primary_muscles = array['isquiotibiais']::text[], secondary_muscles = array['glúteo máximo', 'eretores da espinha', 'gastrocnêmio', 'sóleo', 'flexores do antebraço']::text[]
  where id = '711f869b-a723-427b-bc59-19abb3227b51' and name = 'Stiff com Halteres'; -- movekit/alta · MoveKit: Stiff-Legged Dumbbell Deadlift
update public.exercises set movement_pattern = 'hinge', functional_family = 'hinge_posterior', primary_muscles = array['isquiotibiais', 'glúteo máximo']::text[], secondary_muscles = array['eretores da espinha']::text[]
  where id = '0ac4a07e-8048-4389-b2b5-75b5c628c2df' and name = 'Stiff no smith'; -- manual/media
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['tríceps braquial', 'deltoide anterior']::text[]
  where id = 'b529a8d5-3e92-4f0e-8eb7-0583b26fb9dd' and name = 'Supino convergente na máquina'; -- movekit/media · MoveKit: Iso-Lateral Bench Press (Hammer Strength)
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['tríceps braquial', 'deltoide anterior']::text[]
  where id = 'a7d79577-baac-4500-8a43-d11b43dc2d28' and name = 'Supino Declinado'; -- movekit/alta · MoveKit: Decline Barbell Bench Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['tríceps braquial', 'deltoide anterior']::text[]
  where id = '51407e95-668a-4a44-b1d0-f8a45f3cca1f' and name = 'Supino declinado na máquina'; -- movekit/alta · MoveKit: Decline Machine Chest Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial', 'peitoral maior']::text[], secondary_muscles = array['deltoide anterior']::text[]
  where id = '19467789-c28b-4032-8131-54001da7ab1e' and name = 'Supino Fechado'; -- movekit+manual/alta · MoveKit: Barbell Close Grip Bench Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior', 'tríceps braquial']::text[]
  where id = 'a132bb63-1745-4a33-a3e5-441b968f0c36' and name = 'Supino Inclinado'; -- movekit/alta · MoveKit: Barbell Incline Bench Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior', 'tríceps braquial']::text[]
  where id = '40c5f39e-17eb-459f-9d7b-3455514df8df' and name = 'Supino Inclinado com Halteres'; -- movekit/alta · MoveKit: Dumbbell Incline Bench Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior', 'tríceps braquial']::text[]
  where id = '83f09986-be29-4226-8f4e-78623958e3c3' and name = 'Supino Inclinado na Máquina'; -- movekit/alta · MoveKit: Incline Machine Chest Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['tríceps braquial', 'deltoide anterior']::text[]
  where id = '9fc68894-87d5-4bb2-b4e4-3ecc0e432332' and name = 'Supino Reto'; -- movekit/alta · MoveKit: Barbell Bench Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['tríceps braquial', 'deltoide anterior']::text[]
  where id = '5ef90296-9da0-4cde-b80d-2a95f60f0462' and name = 'Supino Reto com Halteres'; -- movekit/alta · MoveKit: Dumbbell Bench Press
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'horizontal_push', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['tríceps braquial', 'deltoide anterior']::text[]
  where id = 'fbbe893f-119e-4815-b660-64593fc2f697' and name = 'Supino Reto na Máquina'; -- movekit/alta · MoveKit: Machine Chest Press
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '61bacf3b-eea1-4531-91af-a5309e8c0503' and name = 'Tríceps Coice'; -- movekit/alta · MoveKit: Dumbbell Tricep Kickback
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '35a1069c-37c0-4f2a-8df4-08b1fec089cf' and name = 'Tríceps coice na polia'; -- movekit/alta · MoveKit: Cable Tricep Kickback
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = 'e56e09ba-5cb5-4957-afea-ef3375c2da4b' and name = 'Tríceps Corda'; -- movekit/alta · MoveKit: Cable Rope Pushdown
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '2d9c78d1-ac4d-42f0-a1b2-9e6a9c2c2f2f' and name = 'Tríceps Francês'; -- movekit/media · MoveKit: Dumbbell Seated Overhead Tricep Extension
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = array['reto abdominal']::text[]
  where id = 'f98d83f7-ce0d-481e-865a-49823d15ec99' and name = 'Tríceps francês na polia'; -- movekit/media · MoveKit: Cable Rope Overhead Tricep Extension
update public.exercises set movement_pattern = 'horizontal_push', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = array['peitoral maior', 'deltoide anterior']::text[]
  where id = 'd9dd6e20-be6d-4ac0-9f7b-7b4c348b72ab' and name = 'Tríceps Mergulho na Máquina'; -- movekit+manual/alta · MoveKit: Machine Dips
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '5f864e64-31cd-420a-a60b-584c89f50564' and name = 'Tríceps na Máquina'; -- movekit/alta · MoveKit: Machine Tricep Extension
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = 'a8b8eb4f-e482-4941-934c-d3b420b75b6b' and name = 'Tríceps Pulley com Barra Reta'; -- movekit/alta · MoveKit: Cable Bar Pushdown
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '08a1b2cf-d894-4f86-be8a-6aa73c4143a6' and name = 'Tríceps Testa'; -- movekit/alta · MoveKit: Barbell Skullcrusher
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '64c57b03-64c8-4a1e-a2fc-e867feaa7f83' and name = 'Tríceps testa na polia'; -- manual/media
update public.exercises set movement_pattern = 'isolation', functional_family = 'elbow_extension', primary_muscles = array['tríceps braquial']::text[], secondary_muscles = '{}'::text[]
  where id = '6ec90a44-8ed1-48c5-b2cd-b5ee951135f3' and name = 'Tríceps unilateral na polia'; -- movekit/media · MoveKit: Cable Single Arm Rope Pushdown
update public.exercises set movement_pattern = 'isolation', functional_family = 'horizontal_adduction', primary_muscles = array['peitoral maior']::text[], secondary_muscles = array['deltoide anterior']::text[]
  where id = '2ee45ae0-1af0-49a9-9402-58416546af2e' and name = 'Voador / Pec Deck'; -- movekit/alta · MoveKit: Machine Pec Fly
update public.exercises set movement_pattern = 'isolation', functional_family = 'scapular_rear_delt', primary_muscles = array['deltoide posterior']::text[], secondary_muscles = array['romboides', 'trapézio']::text[]
  where id = 'ed073475-fd6b-4be5-9cce-2a7fd952d984' and name = 'Voador Inverso na Máquina'; -- movekit+manual/alta · MoveKit: Reverse Pec Deck

-- Verificação: deve devolver 0 pendentes e 134 preenchidos.
select
  count(*) filter (where movement_pattern is null or functional_family is null or primary_muscles is null) as pendentes,
  count(*) filter (where movement_pattern is not null and primary_muscles is not null)                      as preenchidos
from public.exercises
where id in (
  '8824120c-333f-41bf-9170-a6ace45f8823',
  'e40c40d0-017c-421d-bb1c-c28733b9c9ca',
  '622a5215-61b2-407d-bcbd-6d42aed0a377',
  '0b2b534d-e9fc-441f-a3a6-29745ce18ec4',
  'c8294a95-adcc-4720-b062-a9b91deffa6b',
  'add69208-b641-4184-827f-fec4308baace',
  'e9e301be-93be-401f-b251-474f03337671',
  'cc830a2d-4f75-4df1-b4b8-f03f7bee5891',
  'c56b11d4-aead-4f59-a405-a1ed779b7590',
  '18f89c5a-0a3a-4b14-accb-4cc2b3061c8c',
  '57269e6c-131b-4ae9-b697-f52646d518e6',
  '907dd188-d2a2-4eda-859c-9c48300194ed',
  'b7dea55e-325c-47ce-a42b-3ea8188f77f1',
  'db3bce5f-9c7f-41b7-bd4a-77e925decbb2',
  'dc7319da-9f6e-4c39-bba0-fa6bed54f79c',
  '47f5fd03-b25b-4e72-bde3-8d9e42746f20',
  '024a1499-6c77-4a3c-8181-481faf5c7217',
  '0f618371-f034-4d1b-81f1-34539ae0f32a',
  '93b4ac20-b6e2-4bd2-9c3a-0246bc62c186',
  '6f0e8b70-34e7-47d2-99a7-ac252947ee90',
  'e9ba9622-1861-4e8c-91ce-f21f0ae53724',
  'fc0e0cb2-a810-4b6e-a1f2-f1393102d2ff',
  'a8b6ea73-f26e-40e2-a030-ce2b635322a8',
  '0de6093a-0c22-47ab-af65-795e193e0b69',
  'ea408309-a0c3-416d-9bb8-c4f927d747fd',
  '3abda4f1-5e4c-4dff-a679-3ecf6d29bbdf',
  '3a5237a3-db57-466c-8e3e-609af1ae6543',
  '2413fc8c-ed5c-4df5-a73f-31f47ffb5039',
  'f68c95f0-85ac-40c1-8c81-4a05dbd8184e',
  '91188e03-e41b-4208-95ac-85d6d2d3eed2',
  '84e622bc-7060-4b6e-b358-73db8809ec3f',
  'e58bc9af-8f6e-4c23-8587-f9f5b6cb439c',
  'dcd9f0ae-4b6e-4fce-9568-0472fd9a51b7',
  '1722b7f6-66a7-42c8-8742-4f4a3ffd7729',
  '33ab2c84-5114-4008-82f0-be4a98c26735',
  '3bae3b7d-1d5f-4dee-ae0f-b89e767341c0',
  '116d6c2a-ac82-41e6-bcde-ceb5ad329b28',
  '0cd3e76a-755d-402c-ac37-339e92ca4506',
  'cf511a07-e257-4b7f-899e-8b7d54732168',
  '236af807-2e95-4f71-85e6-b2cd3f4c1a47',
  '2c13229e-a230-41f4-8b4a-e89561b2eb84',
  '8030fa7d-dc48-4f0b-bc67-225c295ff497',
  'bef56adf-ce8a-4fd1-9081-0a5829e81ff2',
  '9c5e78d8-e05b-4c5e-be06-4b350d88074a',
  '175d0a49-2059-4686-9266-cbac858b04dd',
  '7e96b531-7bfa-41cd-89a3-59610402a6b3',
  '1fccd2ea-111b-4ef2-ad55-1ceafbc09843',
  '185dcdda-0d55-4c56-8537-8dff2476baad',
  'cf9c707f-e225-4cec-bcc9-c9e4e8a850ba',
  '6103732f-97a4-4493-a7cb-a6596453c978',
  '6689d63c-891b-42ec-9e93-62f67e779d4a',
  'b258070e-51ed-4d8e-aef3-eee85aedd738',
  '7bcfeecd-be39-4a02-85be-13519856c39a',
  'e629b518-83b1-46ec-886d-af9061b61631',
  'ed7e7ce2-2282-4f4d-8c49-402b7832829e',
  'f4e37418-153c-4b52-8e93-8642b03159bc',
  '34488fc2-8f09-490a-a6ee-5bbc6359ee3c',
  '81fac868-6f59-4b20-b28c-32f38595011c',
  '8875c0df-779e-43a8-883d-df837277890d',
  'cdb86b25-06d0-4f86-a691-3f8f8131482f',
  '7e9453ac-70e8-4c9c-9d39-37330c8e94f6',
  '5586c5ab-3676-4579-94c6-325ef0cb6070',
  'ed1739b3-6cb0-430a-aaa1-1c8a08182ef0',
  '25a95240-0e7e-4929-b205-f034103bf8be',
  '028dddc2-18ad-4055-97fe-aee1b773c6fa',
  '5e14db5e-a599-4fd6-8400-57435a9a692e',
  'e97a2857-2b53-4afa-b61c-adf66a654fcc',
  '67d8cac2-bc86-4ba7-8465-b44b31b17875',
  '48394c94-de6f-4d15-8b29-00826c277e88',
  '51bd7d60-8a24-4191-adf2-ea5b6e4186f7',
  'b8daabae-34e4-402d-9a17-67b8c50e1c44',
  '8a476487-ffb4-4e7e-b197-c026fcfa3a61',
  '49febb82-04fd-413d-a3f7-1f02a194f94a',
  'a837fc45-3fcb-4c64-b8fc-04a4c9f6ee49',
  'f82c8ade-98db-4cf7-a125-4d6e2aaa6629',
  '32f18598-589e-4893-8140-787bb861b91b',
  '7d87cc5e-6691-420e-b051-a0400ffe8e12',
  '8e09f8be-ecb8-47f2-9b6a-ee9b0b658886',
  '4e4cc721-84b8-4672-9302-288235ffffa1',
  '21e7b407-79e5-41c5-9d2f-a58a8a65c200',
  '725a8c87-9d3e-4036-b2c7-cc21ca44625a',
  'b1103268-ebdd-4436-a38f-bb1784c7cd17',
  '00b03d5d-c9f2-4599-9b57-e1fe9a839dc8',
  '5a5fe25e-9a3f-4bca-821e-c3ced0af6b12',
  'a0bce9c9-a022-4e6a-ba68-93d27871c130',
  'e667b281-998c-4d96-833f-0f3d8a21f33b',
  '0ce70eee-73ad-4ef6-b9dd-fe754c4d3872',
  'e971e042-dd60-47b8-bd91-18d23fa2eab2',
  '1ce6ff98-ccef-414d-b930-cd9f99c8d04b',
  '4f730907-1aec-4944-a962-1e30b047ce2f',
  'dad01d73-16d9-480b-b4a2-40c07b73b9cb',
  '7d641048-2ad8-4eec-a986-98e5f5a58d4c',
  '472a4859-b1f5-4a1d-9f2c-b0532d87e740',
  '1663d932-f23c-45ae-a845-6a2977c8e69c',
  '7cf0bc1d-a6c2-491f-b8b2-ccc4a46f5a74',
  'd2deb415-d5b7-4230-96a2-10292395a525',
  '68f4cc81-a4d7-4df6-9677-d92c4890b73b',
  '8603cfee-d55b-4f5a-933e-a4c183a7c6f8',
  '778ce37b-7495-4bad-8381-03780ff3db66',
  '7a6ea803-69b5-4c77-88f5-a699e5a6a130',
  '68c7ca0e-fb03-4ce3-ad19-0175d2b801a0',
  'd1da77ad-5eb3-4225-8efd-b6c6da6ff201',
  'a95aa760-46ca-4a3d-aac3-b3c9d36dff95',
  'd91d4bfc-ae7d-40b8-a475-22536644cf84',
  '93c5a25a-5f3b-4c53-a41c-0131f938a498',
  'b111b3fd-0285-40ae-9854-994e8054c29e',
  'c8dd999d-05a2-4e10-88d1-ab418bdf76fc',
  '035edcb4-88bc-4cf8-bf5e-04186041654e',
  '15cb302d-5523-47a3-9944-815dced2a831',
  '711f869b-a723-427b-bc59-19abb3227b51',
  '0ac4a07e-8048-4389-b2b5-75b5c628c2df',
  'b529a8d5-3e92-4f0e-8eb7-0583b26fb9dd',
  'a7d79577-baac-4500-8a43-d11b43dc2d28',
  '51407e95-668a-4a44-b1d0-f8a45f3cca1f',
  '19467789-c28b-4032-8131-54001da7ab1e',
  'a132bb63-1745-4a33-a3e5-441b968f0c36',
  '40c5f39e-17eb-459f-9d7b-3455514df8df',
  '83f09986-be29-4226-8f4e-78623958e3c3',
  '9fc68894-87d5-4bb2-b4e4-3ecc0e432332',
  '5ef90296-9da0-4cde-b80d-2a95f60f0462',
  'fbbe893f-119e-4815-b660-64593fc2f697',
  '61bacf3b-eea1-4531-91af-a5309e8c0503',
  '35a1069c-37c0-4f2a-8df4-08b1fec089cf',
  'e56e09ba-5cb5-4957-afea-ef3375c2da4b',
  '2d9c78d1-ac4d-42f0-a1b2-9e6a9c2c2f2f',
  'f98d83f7-ce0d-481e-865a-49823d15ec99',
  'd9dd6e20-be6d-4ac0-9f7b-7b4c348b72ab',
  '5f864e64-31cd-420a-a60b-584c89f50564',
  'a8b8eb4f-e482-4941-934c-d3b420b75b6b',
  '08a1b2cf-d894-4f86-be8a-6aa73c4143a6',
  '64c57b03-64c8-4a1e-a2fc-e867feaa7f83',
  '6ec90a44-8ed1-48c5-b2cd-b5ee951135f3',
  '2ee45ae0-1af0-49a9-9402-58416546af2e',
  'ed073475-fd6b-4be5-9cce-2a7fd952d984'
);

commit;

-- ---------- Seção 2 · Cadastros ambíguos (doc 05a §6, casos 1, 2 e 10) — DECISÃO HUMANA ---------
-- Tudo comentado. Nenhuma opção renomeia, apaga ou troca id. Descomente só a escolha do treinador.
--
-- Caso 1 · Rosca Scott / Rosca Scott na Máquina / Rosca Direta na Máquina (todos equipment = 'machine',
--          todos caem em "Machine Preacher Curl").
--   Escolha A — "Rosca Scott" é banco Scott com barra W (mídia certa: EZ Bar Preacher Curl). Muda só o
--   equipamento; o gerador passa a tratá-la como barra (verificar impacto em planos "sem barra" antes).
-- update public.exercises set equipment = 'barbell'
--   where id = 'b111b3fd-0285-40ae-9854-994e8054c29e' and name = 'Rosca Scott';
--   Escolha B — manter 'machine' e só registrar a nota para a revisão de mídia (sem efeito em motores).
-- update public.exercises set description = coalesce(description, '') || E'\n[Fase 24] Cadastro ambíguo: confirmar se é banco Scott com barra W ou máquina articulada antes de fixar a mídia.'
--   where id = 'b111b3fd-0285-40ae-9854-994e8054c29e' and name = 'Rosca Scott';
--   Escolha C — "Rosca Direta na Máquina" é máquina articulada em pé (não há item MoveKit): marcar
--   kill switch para ela cair no fallback atual quando a flag ligar (coluna criada em PROPOSAL_exercise_media.sql).
-- update public.exercises set motion_disabled = true
--   where id = '778ce37b-7495-4bad-8381-03780ff3db66' and name = 'Rosca Direta na Máquina';
--
-- Caso 2 · Desenvolvimento com Barra / com Halteres / no smith (×2): o banco não registra posição
--          (em pé × sentado) e o MoveKit tem as duas por implemento. O doc 05 escolheu em pé para barra e
--          sentado para halteres e Smith.
--   Escolha A — aceitar a escolha do doc 05 e não mexer no esquema (a mídia é revisada por humano).
--   Escolha B — criar a coluna aditiva e nula (nenhum código lê; só documenta a variante para a revisão):
-- alter table public.exercises add column if not exists position text
--   check (position is null or position in ('standing','seated','lying','kneeling'));
-- comment on column public.exercises.position is 'Fase 24: posição corporal da variante cadastrada; só informativa.';
-- update public.exercises set position = 'standing' where id = 'e58bc9af-8f6e-4c23-8587-f9f5b6cb439c' and name = 'Desenvolvimento com Barra';
-- update public.exercises set position = 'seated'   where id = 'dcd9f0ae-4b6e-4fce-9568-0472fd9a51b7' and name = 'Desenvolvimento com Halteres';
-- update public.exercises set position = 'seated'   where id = '33ab2c84-5114-4008-82f0-be4a98c26735' and name = 'Desenvolvimento no smith';
-- update public.exercises set position = 'seated'   where id = '3bae3b7d-1d5f-4dee-ae0f-b89e767341c0' and name = 'Desenvolvimento no Smith Machine';
--
-- Caso 10 · "Remada cavalinho (T-bar)" (machine) × "Remada Cavalinho / Remada T" (barbell).
--   Mesmo movimento, implemento diferente. NÃO unificar (renomear/apagar quebra os motores que usam o
--   nome como contrato e o histórico). Decisão proposta: manter os dois registros e dois clipes
--   distintos (Machine Plate Loaded T Bar Row × Landmine T Bar Rows). Nenhum SQL necessário.

-- ---------- Rollback (reversível) --------------------------------------------------------------
-- update public.exercises
--    set movement_pattern = null, functional_family = null, primary_muscles = null, secondary_muscles = null
--  where id in (
--   '8824120c-333f-41bf-9170-a6ace45f8823',
--   'e40c40d0-017c-421d-bb1c-c28733b9c9ca',
--   '622a5215-61b2-407d-bcbd-6d42aed0a377',
--   '0b2b534d-e9fc-441f-a3a6-29745ce18ec4',
--   'c8294a95-adcc-4720-b062-a9b91deffa6b',
--   'add69208-b641-4184-827f-fec4308baace',
--   'e9e301be-93be-401f-b251-474f03337671',
--   'cc830a2d-4f75-4df1-b4b8-f03f7bee5891',
--   'c56b11d4-aead-4f59-a405-a1ed779b7590',
--   '18f89c5a-0a3a-4b14-accb-4cc2b3061c8c',
--   '57269e6c-131b-4ae9-b697-f52646d518e6',
--   '907dd188-d2a2-4eda-859c-9c48300194ed',
--   'b7dea55e-325c-47ce-a42b-3ea8188f77f1',
--   'db3bce5f-9c7f-41b7-bd4a-77e925decbb2',
--   'dc7319da-9f6e-4c39-bba0-fa6bed54f79c',
--   '47f5fd03-b25b-4e72-bde3-8d9e42746f20',
--   '024a1499-6c77-4a3c-8181-481faf5c7217',
--   '0f618371-f034-4d1b-81f1-34539ae0f32a',
--   '93b4ac20-b6e2-4bd2-9c3a-0246bc62c186',
--   '6f0e8b70-34e7-47d2-99a7-ac252947ee90',
--   'e9ba9622-1861-4e8c-91ce-f21f0ae53724',
--   'fc0e0cb2-a810-4b6e-a1f2-f1393102d2ff',
--   'a8b6ea73-f26e-40e2-a030-ce2b635322a8',
--   '0de6093a-0c22-47ab-af65-795e193e0b69',
--   'ea408309-a0c3-416d-9bb8-c4f927d747fd',
--   '3abda4f1-5e4c-4dff-a679-3ecf6d29bbdf',
--   '3a5237a3-db57-466c-8e3e-609af1ae6543',
--   '2413fc8c-ed5c-4df5-a73f-31f47ffb5039',
--   'f68c95f0-85ac-40c1-8c81-4a05dbd8184e',
--   '91188e03-e41b-4208-95ac-85d6d2d3eed2',
--   '84e622bc-7060-4b6e-b358-73db8809ec3f',
--   'e58bc9af-8f6e-4c23-8587-f9f5b6cb439c',
--   'dcd9f0ae-4b6e-4fce-9568-0472fd9a51b7',
--   '1722b7f6-66a7-42c8-8742-4f4a3ffd7729',
--   '33ab2c84-5114-4008-82f0-be4a98c26735',
--   '3bae3b7d-1d5f-4dee-ae0f-b89e767341c0',
--   '116d6c2a-ac82-41e6-bcde-ceb5ad329b28',
--   '0cd3e76a-755d-402c-ac37-339e92ca4506',
--   'cf511a07-e257-4b7f-899e-8b7d54732168',
--   '236af807-2e95-4f71-85e6-b2cd3f4c1a47',
--   '2c13229e-a230-41f4-8b4a-e89561b2eb84',
--   '8030fa7d-dc48-4f0b-bc67-225c295ff497',
--   'bef56adf-ce8a-4fd1-9081-0a5829e81ff2',
--   '9c5e78d8-e05b-4c5e-be06-4b350d88074a',
--   '175d0a49-2059-4686-9266-cbac858b04dd',
--   '7e96b531-7bfa-41cd-89a3-59610402a6b3',
--   '1fccd2ea-111b-4ef2-ad55-1ceafbc09843',
--   '185dcdda-0d55-4c56-8537-8dff2476baad',
--   'cf9c707f-e225-4cec-bcc9-c9e4e8a850ba',
--   '6103732f-97a4-4493-a7cb-a6596453c978',
--   '6689d63c-891b-42ec-9e93-62f67e779d4a',
--   'b258070e-51ed-4d8e-aef3-eee85aedd738',
--   '7bcfeecd-be39-4a02-85be-13519856c39a',
--   'e629b518-83b1-46ec-886d-af9061b61631',
--   'ed7e7ce2-2282-4f4d-8c49-402b7832829e',
--   'f4e37418-153c-4b52-8e93-8642b03159bc',
--   '34488fc2-8f09-490a-a6ee-5bbc6359ee3c',
--   '81fac868-6f59-4b20-b28c-32f38595011c',
--   '8875c0df-779e-43a8-883d-df837277890d',
--   'cdb86b25-06d0-4f86-a691-3f8f8131482f',
--   '7e9453ac-70e8-4c9c-9d39-37330c8e94f6',
--   '5586c5ab-3676-4579-94c6-325ef0cb6070',
--   'ed1739b3-6cb0-430a-aaa1-1c8a08182ef0',
--   '25a95240-0e7e-4929-b205-f034103bf8be',
--   '028dddc2-18ad-4055-97fe-aee1b773c6fa',
--   '5e14db5e-a599-4fd6-8400-57435a9a692e',
--   'e97a2857-2b53-4afa-b61c-adf66a654fcc',
--   '67d8cac2-bc86-4ba7-8465-b44b31b17875',
--   '48394c94-de6f-4d15-8b29-00826c277e88',
--   '51bd7d60-8a24-4191-adf2-ea5b6e4186f7',
--   'b8daabae-34e4-402d-9a17-67b8c50e1c44',
--   '8a476487-ffb4-4e7e-b197-c026fcfa3a61',
--   '49febb82-04fd-413d-a3f7-1f02a194f94a',
--   'a837fc45-3fcb-4c64-b8fc-04a4c9f6ee49',
--   'f82c8ade-98db-4cf7-a125-4d6e2aaa6629',
--   '32f18598-589e-4893-8140-787bb861b91b',
--   '7d87cc5e-6691-420e-b051-a0400ffe8e12',
--   '8e09f8be-ecb8-47f2-9b6a-ee9b0b658886',
--   '4e4cc721-84b8-4672-9302-288235ffffa1',
--   '21e7b407-79e5-41c5-9d2f-a58a8a65c200',
--   '725a8c87-9d3e-4036-b2c7-cc21ca44625a',
--   'b1103268-ebdd-4436-a38f-bb1784c7cd17',
--   '00b03d5d-c9f2-4599-9b57-e1fe9a839dc8',
--   '5a5fe25e-9a3f-4bca-821e-c3ced0af6b12',
--   'a0bce9c9-a022-4e6a-ba68-93d27871c130',
--   'e667b281-998c-4d96-833f-0f3d8a21f33b',
--   '0ce70eee-73ad-4ef6-b9dd-fe754c4d3872',
--   'e971e042-dd60-47b8-bd91-18d23fa2eab2',
--   '1ce6ff98-ccef-414d-b930-cd9f99c8d04b',
--   '4f730907-1aec-4944-a962-1e30b047ce2f',
--   'dad01d73-16d9-480b-b4a2-40c07b73b9cb',
--   '7d641048-2ad8-4eec-a986-98e5f5a58d4c',
--   '472a4859-b1f5-4a1d-9f2c-b0532d87e740',
--   '1663d932-f23c-45ae-a845-6a2977c8e69c',
--   '7cf0bc1d-a6c2-491f-b8b2-ccc4a46f5a74',
--   'd2deb415-d5b7-4230-96a2-10292395a525',
--   '68f4cc81-a4d7-4df6-9677-d92c4890b73b',
--   '8603cfee-d55b-4f5a-933e-a4c183a7c6f8',
--   '778ce37b-7495-4bad-8381-03780ff3db66',
--   '7a6ea803-69b5-4c77-88f5-a699e5a6a130',
--   '68c7ca0e-fb03-4ce3-ad19-0175d2b801a0',
--   'd1da77ad-5eb3-4225-8efd-b6c6da6ff201',
--   'a95aa760-46ca-4a3d-aac3-b3c9d36dff95',
--   'd91d4bfc-ae7d-40b8-a475-22536644cf84',
--   '93c5a25a-5f3b-4c53-a41c-0131f938a498',
--   'b111b3fd-0285-40ae-9854-994e8054c29e',
--   'c8dd999d-05a2-4e10-88d1-ab418bdf76fc',
--   '035edcb4-88bc-4cf8-bf5e-04186041654e',
--   '15cb302d-5523-47a3-9944-815dced2a831',
--   '711f869b-a723-427b-bc59-19abb3227b51',
--   '0ac4a07e-8048-4389-b2b5-75b5c628c2df',
--   'b529a8d5-3e92-4f0e-8eb7-0583b26fb9dd',
--   'a7d79577-baac-4500-8a43-d11b43dc2d28',
--   '51407e95-668a-4a44-b1d0-f8a45f3cca1f',
--   '19467789-c28b-4032-8131-54001da7ab1e',
--   'a132bb63-1745-4a33-a3e5-441b968f0c36',
--   '40c5f39e-17eb-459f-9d7b-3455514df8df',
--   '83f09986-be29-4226-8f4e-78623958e3c3',
--   '9fc68894-87d5-4bb2-b4e4-3ecc0e432332',
--   '5ef90296-9da0-4cde-b80d-2a95f60f0462',
--   'fbbe893f-119e-4815-b660-64593fc2f697',
--   '61bacf3b-eea1-4531-91af-a5309e8c0503',
--   '35a1069c-37c0-4f2a-8df4-08b1fec089cf',
--   'e56e09ba-5cb5-4957-afea-ef3375c2da4b',
--   '2d9c78d1-ac4d-42f0-a1b2-9e6a9c2c2f2f',
--   'f98d83f7-ce0d-481e-865a-49823d15ec99',
--   'd9dd6e20-be6d-4ac0-9f7b-7b4c348b72ab',
--   '5f864e64-31cd-420a-a60b-584c89f50564',
--   'a8b8eb4f-e482-4941-934c-d3b420b75b6b',
--   '08a1b2cf-d894-4f86-be8a-6aa73c4143a6',
--   '64c57b03-64c8-4a1e-a2fc-e867feaa7f83',
--   '6ec90a44-8ed1-48c5-b2cd-b5ee951135f3',
--   '2ee45ae0-1af0-49a9-9402-58416546af2e',
--   'ed073475-fd6b-4be5-9cce-2a7fd952d984'
-- );
