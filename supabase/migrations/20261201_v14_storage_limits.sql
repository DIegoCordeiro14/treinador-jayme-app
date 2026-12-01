-- Coach EDN · APEX V14 (M-13) — limites de tipo e tamanho nos buckets privados.
-- Aplicado em 01/12/2026. Antes: sem limite de tamanho e sem lista de tipos (file_size_limit/allowed_mime_types nulos).
update storage.buckets
   set file_size_limit = 10485760, -- 10 MB
       allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif']
 where id = 'medical-docs';
update storage.buckets
   set file_size_limit = 5242880,  -- 5 MB (a foto é convertida para JPEG ≤ 1280 px no cliente)
       allowed_mime_types = array['image/jpeg','image/png','image/webp']
 where id = 'meal-photos';
-- Reverter: set file_size_limit = null, allowed_mime_types = null nos dois.
