-- Trends: espaço privado para os áudios em alta (MP3/M4A) que a busca diária guarda por 7 dias.
-- Cada usuário só mexe na própria pasta (<id do usuário>/trends/<dia>/...). O site gera links temporários (1 h)
-- para ouvir, baixar e abrir no Meu Editor. Rode uma vez no SQL Editor do Supabase.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trends', 'trends', false, 15728640, array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "trends do dono" on storage.objects;
create policy "trends do dono" on storage.objects
  for all to authenticated
  using (bucket_id = 'trends' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'trends' and (storage.foldername(name))[1] = auth.uid()::text);
