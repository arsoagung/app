-- Leaderboard game-air. Jalankan sekali di SQL Editor Supabase
-- (project yang sama dengan jadi-kuda). Aman dijalankan ulang.
-- Peringkat: waktu tercepat; kalau sama, semprotan paling sedikit.
-- Satu nama = satu baris (huruf besar-kecil dianggap sama).
begin;

create table if not exists public.game_air_leaderboard (
  name_key   text primary key,
  name       text not null,
  time_s     numeric(8,2) not null check (time_s between 5 and 7200),
  presses    integer not null check (presses between 1 and 5000),
  updated_at timestamptz not null default now()
);

-- tanpa policy: akses hanya lewat dua fungsi di bawah
alter table public.game_air_leaderboard enable row level security;
revoke all on public.game_air_leaderboard from anon, authenticated;

create index if not exists game_air_leaderboard_rank_idx
  on public.game_air_leaderboard (time_s, presses, updated_at);

create or replace function public.game_air_submit(
  p_name text, p_time numeric, p_presses integer
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_clean text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_key   text := lower(v_clean);
  v_rows  integer;
  v_best  public.game_air_leaderboard%rowtype;
  v_rank  integer;
  v_total integer;
begin
  if char_length(v_clean) > 14 or v_key !~ '^[[:alpha:]]+( [[:alpha:]]+)*$' then
    raise exception 'nama tidak valid';
  end if;
  if p_time is null or p_time < 5 or p_time > 7200 then
    raise exception 'waktu tidak valid';
  end if;
  if p_presses is null or p_presses < 1 or p_presses > 5000 then
    raise exception 'jumlah semprotan tidak valid';
  end if;

  insert into public.game_air_leaderboard as t (name_key, name, time_s, presses)
  values (v_key, initcap(v_key), round(p_time, 2), p_presses)
  on conflict (name_key) do update
    set name = excluded.name,
        time_s = excluded.time_s,
        presses = excluded.presses,
        updated_at = now()
    where (excluded.time_s, excluded.presses) < (t.time_s, t.presses);
  get diagnostics v_rows = row_count;

  select * into v_best from public.game_air_leaderboard where name_key = v_key;

  select 1 + count(*) into v_rank
  from public.game_air_leaderboard
  where (time_s, presses, updated_at) < (v_best.time_s, v_best.presses, v_best.updated_at);

  select count(*) into v_total from public.game_air_leaderboard;

  return jsonb_build_object(
    'improved', v_rows > 0,
    'rank', v_rank,
    'total', v_total,
    'best_time', v_best.time_s,
    'best_presses', v_best.presses
  );
end;
$$;

create or replace function public.game_air_top()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', r.rank, 'name', r.name, 'key', r.name_key,
           'time', r.time_s, 'presses', r.presses) order by r.rank), '[]'::jsonb)
  from (
    select row_number() over (order by time_s, presses, updated_at) as rank,
           name, name_key, time_s, presses
    from public.game_air_leaderboard
    order by time_s, presses, updated_at
    limit 10
  ) r;
$$;

revoke all on function public.game_air_submit(text, numeric, integer) from public;
revoke all on function public.game_air_top() from public;
grant execute on function public.game_air_submit(text, numeric, integer) to anon, authenticated;
grant execute on function public.game_air_top() to anon, authenticated;

commit;
