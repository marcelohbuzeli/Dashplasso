-- =====================================================================
-- Plassô — Roteiros para o influenciador (rodar UMA vez no Supabase > SQL Editor; pode rodar de novo)
-- Na Central de aprovação, filtro "Influenciador" > "Gerar link": a agência escolhe os roteiros e
-- gera um link só de leitura (roteiros.html?k=<token>) para mandar ao influenciador.
--
-- O pacote fica na coleção "roteiros_influ" (token aleatório e longo, lista de conteúdos e links
-- assinados de 180 dias das imagens de referência). influ_load devolve SÓ os conteúdos daquele
-- pacote, do mesmo dono, e só os campos de gravação: título, formato, data, roteiro, legenda e
-- referências. Nada de observações internas, status, finanças ou outros conteúdos.
-- Os textos vêm ao vivo: se você corrigir o roteiro no Dashplasso, o link já mostra a versão nova.
-- =====================================================================

create index if not exists records_influ_token_idx on public.records ((data->>'token')) where collection = 'roteiros_influ';

create or replace function public.influ_load(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.records;
  lista jsonb;
begin
  if p_token is null or length(p_token) < 24 or length(p_token) > 120 then
    return null;
  end if;

  select * into p from public.records
   where collection = 'roteiros_influ' and data->>'token' = p_token
   limit 1;
  if not found or coalesce((p.data->>'desativado')::boolean, false) then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', t.id,
           'headline', t.data->>'headline',
           'title', t.data->>'title',
           'type', t.data->>'type',
           'date', t.data->>'date',
           'roteiro', t.data->>'roteiro',
           'legenda', coalesce(t.data->>'legenda', t.data->>'caption'),
           'referenciasLinks', t.data->>'referenciasLinks',
           'referencias', t.data->'referencias'
         )) order by ids.ord), '[]'::jsonb)
    into lista
    from jsonb_array_elements_text(coalesce(p.data->'taskIds', '[]'::jsonb)) with ordinality as ids(tid, ord)
    join public.records t
      on t.owner = p.owner and t.collection = 'tasks' and t.id = ids.tid;

  return jsonb_strip_nulls(jsonb_build_object(
    'cliente', p.data->>'cliente',
    'nome', p.data->>'nome',
    'em', p.data->>'criadoEm',
    'urls', p.data->'urls',
    'roteiros', lista
  ));
end;
$$;

revoke all on function public.influ_load(text) from public;
grant execute on function public.influ_load(text) to anon, authenticated;
