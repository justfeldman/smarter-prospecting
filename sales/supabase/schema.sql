-- The Sales board's database. Paste all of it into Supabase once: SQL Editor, New query, Run.

-- Who may see the board. Everybody else sees nothing, even with an account.
create table public.team (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null unique check (length(name) between 1 and 60)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  -- What identifies a business, so the same one is never added twice. Empty when there is no website.
  site text unique check (length(site) <= 200),
  name text not null check (length(name) between 1 and 200),
  kind text check (length(kind) <= 80),
  country text check (length(country) <= 60),
  city text check (length(city) <= 120),
  locations integer check (locations > 0),
  phone text check (length(phone) <= 60),
  website text check (website ~* '^https?://' and length(website) <= 500),
  person text check (length(person) <= 120),
  title text check (length(title) <= 160),
  score integer check (score between 0 and 100),
  why jsonb not null default '[]' check (jsonb_typeof(why) = 'array'),
  call text check (length(call) <= 2000),
  message text check (length(message) <= 2000),
  -- What their own website says: about, news and the email addresses published there.
  research jsonb check (jsonb_typeof(research) = 'object' and length(research::text) <= 20000),
  -- The email being written, its state (draft, approved) and the ones sent before.
  email jsonb check (jsonb_typeof(email) = 'object' and length(email::text) <= 100000),
  -- Why they answered, bought or said no, and how our ads did for them.
  learned jsonb check (jsonb_typeof(learned) = 'object' and length(learned::text) <= 5000),
  -- Where we found it. A removed lead is kept, so that a new search does not bring it back.
  source text check (length(source) <= 500),
  stage text not null default 'new'
    check (stage in ('new', 'contacted', 'replied', 'meeting', 'won', 'lost', 'removed')),
  owner text references public.team (name) on update cascade on delete set null,
  due date,
  value integer check (value between 0 and 10000000),
  lost_reason text check (length(lost_reason) <= 80),
  -- What somebody says happened. It goes into the history at once, and is empty again after that.
  happened text check (length(happened) <= 80),
  note text not null default '' check (length(note) <= 4000),
  log jsonb not null default '[]',
  created_at timestamptz not null default now(),
  moved_at timestamptz not null default now()
);

-- What every email is written from. There is one.
create table public.playbook (
  id integer primary key default 1 check (id = 1),
  words jsonb not null default '{}' check (jsonb_typeof(words) = 'object' and length(words::text) <= 20000)
);
insert into public.playbook default values;

create function public.is_team() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.team where user_id = (select auth.uid())) $$;

-- The history is written here, so that no page can forget it or change it.
create function public.note_stage() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
declare
  who text := (select name from public.team where user_id = (select auth.uid()));
begin
  if tg_op = 'INSERT' then
    new.log := '[]';
    new.created_at := now();
  else
    new.log := old.log;
    new.created_at := old.created_at;
    new.moved_at := old.moved_at;
    if new.stage = old.stage and new.happened is null then return new; end if;
  end if;
  if tg_op = 'INSERT' or new.stage <> old.stage then new.moved_at := now(); end if;
  if new.stage <> 'lost' then new.lost_reason := null; end if;
  new.log := new.log || jsonb_strip_nulls(
    jsonb_build_object('at', now(), 'stage', new.stage, 'by', who, 'what', new.happened));
  new.happened := null;
  return new;
end $$;
create trigger note_stage before insert or update on public.leads
  for each row execute function public.note_stage();

alter table public.team enable row level security;
alter table public.leads enable row level security;
alter table public.playbook enable row level security;
revoke all on public.team, public.leads, public.playbook from anon, authenticated;
grant select on public.team to authenticated;
grant select, insert, update on public.leads to authenticated;
grant select, update on public.playbook to authenticated;
create policy "The team reads the playbook" on public.playbook for select to authenticated using (public.is_team());
create policy "The team changes the playbook" on public.playbook for update to authenticated
  using (public.is_team()) with check (public.is_team());
create policy "The team sees the team" on public.team for select to authenticated using (public.is_team());
create policy "The team sees leads" on public.leads for select to authenticated using (public.is_team());
create policy "The team adds leads" on public.leads for insert to authenticated with check (public.is_team());
create policy "The team changes leads" on public.leads for update to authenticated
  using (public.is_team()) with check (public.is_team());
