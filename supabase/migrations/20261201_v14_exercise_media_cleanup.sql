-- Coach EDN · APEX V14 (M-08) — saneamento da mídia de exercícios.
-- Regra: nunca mostrar vídeo de outro exercício/variante nem link quebrado. Sem vídeo, o app mostra
-- "demonstração em produção" e as instruções em texto. Fonte: docs/apex-v14/06-EXERCISE-MEDIA-COVERAGE.csv.
-- Reversível: os valores antigos estão nos comentários.

-- quebrados / incorporação bloqueada
update public.exercises set youtube_url = null where id = '40c5f39e-17eb-459f-9d7b-3455514df8df'; -- Supino Inclinado com Halteres · era https://www.youtube.com/watch?v=Fynry-4KKOo (oEmbed 401)
update public.exercises set youtube_url = null where id = '1fccd2ea-111b-4ef2-ad55-1ceafbc09843'; -- Face Pull · era https://www.youtube.com/watch?v=kYMTJAx_dTM (oEmbed 401)
update public.exercises set youtube_url = null where id = '5e14db5e-a599-4fd6-8400-57435a9a692e'; -- Panturrilha em Pé · era https://www.youtube.com/watch?v=-M4-G8p1fCI (404)
-- exercício/variante errados
update public.exercises set youtube_url = null where id = 'a132bb63-1745-4a33-a3e5-441b968f0c36'; -- Supino Inclinado (barra) · era https://www.youtube.com/watch?v=RGeSgQmO1EU (mostra halteres)
update public.exercises set youtube_url = null where id = '5ef90296-9da0-4cde-b80d-2a95f60f0462'; -- Supino Reto com Halteres · era https://www.youtube.com/watch?v=G-i3jMIbDmo (é supino inclinado)
update public.exercises set youtube_url = null where id = 'bef56adf-ce8a-4fd1-9081-0a5829e81ff2'; -- Elevação Pélvica (peso corporal) · era https://www.youtube.com/watch?v=xDmFkJxPzeM (hip thrust com barra)
