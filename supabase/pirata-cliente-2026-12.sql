-- =====================================================================
-- Plassô — Pirata: vídeos das referências + link para o cliente (rodar UMA vez no Supabase > SQL Editor)
-- 1) O espaço privado "referencias" passa a aceitar vídeos .mp4 (até 50 MB): o Jarvis guarda o vídeo
--    de cada anúncio para tocar dentro do Dashplasso, sem depender da Biblioteca.
-- 2) portal_pirata: entrega ao cliente, pelo link exclusivo dele (mesmo token do portal), SÓ a
--    pesquisa que a agência marcou como enviada, e só se for dele. Nada de pedido interno
--    (observações), nada de outros clientes.
-- =====================================================================

update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4']
 where id = 'referencias';

create or replace function public.portal_pirata(p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.records;
  p public.records;
begin
  if p_token is null or length(p_token) < 24 or p_id is null or length(p_id) > 120 then
    return null;
  end if;

  select * into c from public.records
   where collection = 'clients' and data->>'portalToken' = p_token
   limit 1;
  if not found then
    return null;
  end if;

  select * into p from public.records
   where owner = c.owner and collection = 'pirata' and id = p_id
     and data->>'status' = 'pronto'
     and data ? 'compartilhado'
     and (coalesce(data->>'clienteId', '') = coalesce(c.data->>'id', '-')
          or lower(trim(data->>'cliente')) = lower(trim(c.data->>'name')))
   limit 1;
  if not found then
    return null;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'cliente', c.data->>'name',
    'em', p.data->'em',
    'resumo', p.data->'resumo',
    'termos', p.data->'termos',
    'analisados', p.data->'analisados',
    'referencias', p.data->'referencias',
    'padroes', p.data->'padroes',
    'roteiros', p.data->'roteiros',
    'estaticos', p.data->'estaticos',
    'plano_teste', p.data->'plano_teste',
    'urls', p.data->'compartilhado'->'urls'
  ));
end;
$$;

revoke all on function public.portal_pirata(text, text) from public;
grant execute on function public.portal_pirata(text, text) to anon, authenticated;
