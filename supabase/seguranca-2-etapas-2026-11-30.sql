-- Verificação em 2 etapas (TOTP, app autenticador) exigida no banco — 30/11/2026.
-- Rodar uma vez no Supabase > SQL Editor. Pode rodar de novo sem problema.
--
-- Regra: se a conta tem um app autenticador ATIVADO, só uma sessão que passou pela
-- 2ª etapa (aal2) lê ou grava dados. Quem só tem a senha (aal1) não vê nada.
-- Enquanto a conta não ativar a 2ª etapa, tudo funciona como antes (não tranca ninguém).
-- As funções do portal, briefing e orçamento (por token, sem login) não mudam.

create or replace function public.mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f
                      where f.user_id = auth.uid() and f.status = 'verified');
$$;

revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- política RESTRITIVA: soma com a "só o dono" que já existe (as duas precisam passar)
do $$
declare t text;
begin
  foreach t in array array['records', 'ig_agendamentos', 'ig_contas', 'ig_metricas_dia',
                           'ig_metricas_posts', 'notificacoes', 'push_inscricoes'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "exige 2 etapas" on public.%I', t);
      execute format('create policy "exige 2 etapas" on public.%I as restrictive for all to authenticated
                        using (public.mfa_ok()) with check (public.mfa_ok())', t);
    end if;
  end loop;
end $$;

-- arquivos (postagens, projetos, referências, prints do Pirata)
drop policy if exists "exige 2 etapas" on storage.objects;
create policy "exige 2 etapas" on storage.objects as restrictive for all to authenticated
  using (public.mfa_ok()) with check (public.mfa_ok());
