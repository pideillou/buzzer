-- Buzzer : schéma Supabase
-- À exécuter une seule fois dans Supabase > SQL Editor.

-- Une partie (salle), identifiée par un code de 4 lettres.
-- mode : 'host'       = l'animateur réarme et ne buzze pas
--        'host_plays' = l'animateur réarme et peut buzzer
--        'auto'       = réarmement automatique après auto_delay secondes
create table public.rooms (
  code        text primary key check (code ~ '^[A-Z]{4}$'),
  mode        text not null default 'host' check (mode in ('host', 'host_plays', 'auto')),
  auto_delay  integer not null default 5 check (auto_delay between 2 and 30),
  round       integer not null default 1,
  created_at  timestamptz not null default now()
);

create table public.players (
  id         uuid primary key,
  room_code  text not null references public.rooms (code) on delete cascade,
  name       text not null check (char_length(name) between 1 and 20),
  is_host    boolean not null default false,
  joined_at  timestamptz not null default now()
);

-- Un seul buzz possible par manche : la clé primaire (room_code, round)
-- garantit que seul le premier arrivé sur le serveur est enregistré.
create table public.buzzes (
  room_code  text not null references public.rooms (code) on delete cascade,
  round      integer not null,
  player_id  uuid not null references public.players (id) on delete cascade,
  buzzed_at  timestamptz not null default now(),
  primary key (room_code, round)
);

-- Buzzer : renvoie true si le joueur est le premier de la manche.
create or replace function public.buzz(p_code text, p_player uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round    integer;
  v_mode     text;
  v_is_host  boolean;
  v_inserted integer;
begin
  select round, mode into v_round, v_mode from rooms where code = p_code;
  if v_round is null then
    return false;
  end if;

  select is_host into v_is_host from players where id = p_player and room_code = p_code;
  if v_is_host is null then
    return false; -- le joueur n'appartient pas à cette partie
  end if;
  if v_mode = 'host' and v_is_host then
    return false; -- dans ce mode, l'animateur ne buzze pas
  end if;

  insert into buzzes (room_code, round, player_id)
  values (p_code, v_round, p_player)
  on conflict do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$$;

-- Réarmer : passe à la manche suivante, seulement si la manche n'a pas déjà changé.
create or replace function public.rearm(p_code text, p_round integer)
returns void
language sql
security definer
set search_path = public
as $$
  update rooms set round = round + 1 where code = p_code and round = p_round;
$$;

-- Sécurité : lecture libre, création de parties et de joueurs libre,
-- mais les buzz et réarmements passent uniquement par les fonctions ci-dessus.
alter table public.rooms   enable row level security;
alter table public.players enable row level security;
alter table public.buzzes  enable row level security;

create policy "rooms_lecture"   on public.rooms   for select using (true);
create policy "rooms_creation"  on public.rooms   for insert with check (true);
create policy "players_lecture" on public.players for select using (true);
create policy "players_ajout"   on public.players for insert with check (true);
create policy "buzzes_lecture"  on public.buzzes  for select using (true);

-- Droits d'accès : les projets Supabase récents ne les donnent plus automatiquement.
-- Les règles RLS ci-dessus limitent ensuite ce que chaque droit permet.
grant usage on schema public to anon, authenticated;
grant select, insert on public.rooms   to anon, authenticated;
grant select, insert on public.players to anon, authenticated;
grant select         on public.buzzes  to anon, authenticated;

grant execute on function public.buzz(text, uuid) to anon, authenticated;
grant execute on function public.rearm(text, integer) to anon, authenticated;

-- Temps réel : diffuser les changements de ces tables aux navigateurs.
alter publication supabase_realtime add table public.rooms, public.players, public.buzzes;

-- Confidentialité : chaque partie est supprimée au plus tard 24 heures après sa création,
-- avec ses joueurs et ses buzz (suppression en cascade). La tâche passe toutes les 15 minutes
-- et supprime les parties de plus de 23 h 45 : aucune ne dépasse donc 24 heures.
create extension if not exists pg_cron;
select cron.schedule(
  'nettoyage-parties',
  '*/15 * * * *',
  $$delete from public.rooms where created_at < now() - interval '23 hours 45 minutes'$$
);
