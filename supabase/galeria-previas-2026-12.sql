-- Plassô — prévias da aba "Galeria" do portal do cliente (rodar UMA vez no Supabase > SQL Editor)
-- Bucket público só para trechos curtos e sem som dos vídeos; o nome é o id do arquivo no Drive.
-- Quem só tem o link lê o arquivo; enviar, trocar ou listar é só para o dono do sistema.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('previas', 'previas', true, 3145728, array['video/mp4'])
on conflict (id) do update set public = true, file_size_limit = 3145728, allowed_mime_types = array['video/mp4'];

drop policy if exists "previas do dono" on storage.objects;
create policy "previas do dono" on storage.objects
  for all to authenticated
  using (bucket_id = 'previas' and exists (select 1 from public.records r where r.owner = auth.uid() and r.collection = 'clients'))
  with check (bucket_id = 'previas' and exists (select 1 from public.records r where r.owner = auth.uid() and r.collection = 'clients'));
