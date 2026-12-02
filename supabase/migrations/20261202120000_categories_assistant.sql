-- =============================================================================
-- Categorias (normalização e exclusão com reclassificação) e SGPE Inteligente
-- (histórico de conversas e limite de uso). Não altera nem apaga dados existentes.
-- =============================================================================

create function private.normalize_category_name() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  return new;
end;
$$;

create trigger categories_normalize_name
  before insert or update of name on public.categories
  for each row execute function private.normalize_category_name();

create function public.delete_category(p_company_id uuid, p_category_id uuid, p_move_to uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.assert_member(p_company_id);

  perform 1 from public.categories where id = p_category_id and company_id = p_company_id for update;
  if not found then
    raise exception 'category_not_found' using errcode = 'SG006';
  end if;

  if exists (select 1 from public.products where company_id = p_company_id and category_id = p_category_id) then
    if p_move_to is null then
      raise exception 'category_in_use' using errcode = 'SG005';
    end if;
    if p_move_to = p_category_id then
      raise exception 'invalid_move_target' using errcode = 'SG005';
    end if;
    perform 1 from public.categories where id = p_move_to and company_id = p_company_id for share;
    if not found then
      raise exception 'category_not_found' using errcode = 'SG006';
    end if;
    update public.products set category_id = p_move_to
     where company_id = p_company_id and category_id = p_category_id;
  end if;

  delete from public.categories where id = p_category_id and company_id = p_company_id;
end;
$$;
revoke all on function public.delete_category(uuid, uuid, uuid) from public, anon;
grant execute on function public.delete_category(uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Assistente: cada pessoa só enxerga as próprias conversas.
-- ---------------------------------------------------------------------------
create table public.ai_conversations (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (company_id, id)
);
create index ai_conversations_owner_idx on public.ai_conversations (company_id, user_id, created_at desc);

create table public.ai_messages (
  id              bigint generated always as identity primary key,
  company_id      uuid not null,
  conversation_id uuid not null,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (char_length(content) between 1 and 8000),
  created_at      timestamptz not null default now(),
  foreign key (company_id, conversation_id) references public.ai_conversations (company_id, id) on delete cascade
);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, id);

-- Registro de uso: o cliente não lê nem apaga (apagar conversas não zera o limite).
create table public.ai_usage (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id    uuid not null,
  created_at timestamptz not null default now()
);
create index ai_usage_company_idx on public.ai_usage (company_id, created_at desc);

revoke all on public.ai_conversations, public.ai_messages, public.ai_usage from anon, authenticated;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_usage enable row level security;

grant select, delete, insert (company_id, title) on public.ai_conversations to authenticated;
grant select, insert (company_id, conversation_id, role, content) on public.ai_messages to authenticated;

create policy ai_conversations_own on public.ai_conversations for all to authenticated
  using (user_id = (select auth.uid()) and private.is_company_member(company_id))
  with check (user_id = (select auth.uid()) and private.is_company_member(company_id));

-- A subconsulta respeita o RLS de ai_conversations: só alcança conversas próprias.
create policy ai_messages_own on public.ai_messages for all to authenticated
  using (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.company_id = ai_messages.company_id))
  with check (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.company_id = ai_messages.company_id));

-- Consome uma pergunta: 6 por minuto e 100 por dia por pessoa; 300 por dia por empresa.
create function public.consume_ai_quota(p_company_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  perform private.assert_member(p_company_id);
  perform pg_advisory_xact_lock(hashtextextended('ai:' || p_company_id::text, 0));

  if (select count(*) from public.ai_usage where company_id = p_company_id and user_id = v_uid
        and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'ai_rate_limit' using errcode = 'SG005';
  end if;
  if (select count(*) from public.ai_usage where company_id = p_company_id and user_id = v_uid
        and created_at > now() - interval '1 day') >= 100
     or (select count(*) from public.ai_usage where company_id = p_company_id
        and created_at > now() - interval '1 day') >= 300 then
    raise exception 'ai_daily_limit' using errcode = 'SG005';
  end if;

  insert into public.ai_usage (company_id, user_id) values (p_company_id, v_uid);
end;
$$;
revoke all on function public.consume_ai_quota(uuid) from public, anon;
grant execute on function public.consume_ai_quota(uuid) to authenticated;
