-- Elovik Clientes: tabela de leads + trava por chave + ping anti-pausa
create extension if not exists pgcrypto;

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  nome text not null,
  servico text not null default 'sites',
  segmento text,
  cidade text,
  uf text,
  whatsapp text not null,
  instagram text,
  site text,
  motivo text,
  mensagem text,
  status text not null default 'novo' check (status in ('novo','enviado','respondeu','negociando','fechado','perdido')),
  valor numeric,
  notas text,
  proximo_contato date,
  contatado_em timestamptz,
  fonte text
);
create unique index if not exists leads_whatsapp_servico on public.leads (whatsapp, servico);
create index if not exists leads_status on public.leads (status);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();

-- A chave fica só no banco e no link salvo (#k=...), nunca no código público
create table if not exists public.app_secret (id int primary key default 1, chave text not null);
alter table public.app_secret enable row level security;
insert into public.app_secret (id, chave) values (1, 'TROQUE_PELA_SUA_CHAVE')
  on conflict (id) do update set chave = excluded.chave;

create or replace function public.chave_ok() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(current_setting('request.headers', true)::json->>'x-elovik-key', '') = (select chave from app_secret where id = 1)
$$;

alter table public.leads enable row level security;
drop policy if exists "leads com chave" on public.leads;
create policy "leads com chave" on public.leads for all to anon, authenticated
  using (public.chave_ok()) with check (public.chave_ok());

-- Ping usado pelo GitHub Actions a cada 3 dias para o projeto não pausar
create table if not exists public.keepalive (id int primary key default 1, pinged_at timestamptz not null default now());
alter table public.keepalive enable row level security;
create or replace function public.ping() returns timestamptz language sql volatile security definer set search_path = public as $$
  insert into keepalive (id, pinged_at) values (1, now())
  on conflict (id) do update set pinged_at = now()
  returning pinged_at
$$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon;

-- Acesso pela API (a trava real é a policy acima)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.leads to anon, authenticated;
revoke all on public.app_secret from anon, authenticated;
revoke all on public.keepalive from anon, authenticated;
