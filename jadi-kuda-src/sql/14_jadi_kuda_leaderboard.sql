-- =====================================================================
--  14_jadi_kuda_leaderboard.sql — leaderboard game "Jadi Kuda"
--  Jalankan sekali di SQL Editor (project yang sama dengan coffeelog).
--  Idempotent: aman di-run ulang. Tidak menyentuh tabel / fungsi lain.
--
--  Aturan:
--   * Satu nama = satu baris (huruf besar-kecil dianggap sama).
--   * Skor baru hanya menggantikan kalau lebih tinggi
--     (skor sama -> menggantikan kalau waktunya lebih cepat).
--   * Game tidak pakai login, jadi client (anon) tidak boleh menulis
--     langsung ke tabel; semua lewat dua fungsi di bawah.
-- =====================================================================
begin;

create table if not exists public.jadikuda_leaderboard (
  name_key   text primary key,                -- lower(nama), kunci anti-duplikat
  name       text not null,                   -- nama tampilan (Huruf awal besar)
  score      integer not null check (score between 0 and 50000),
  time_s     numeric(8,2) not null check (time_s between 10 and 7200),
  updated_at timestamptz not null default now()
);

alter table public.jadikuda_leaderboard enable row level security;
-- sengaja TANPA policy: anon/authenticated tidak bisa baca/tulis langsung.
revoke all on public.jadikuda_leaderboard from anon, authenticated;

create index if not exists jadikuda_lb_rank_idx
  on public.jadikuda_leaderboard (score desc, time_s asc);

-- ---------------------------------------------------------------
-- Kirim skor (dipanggil game setelah sertifikat dibuat)
-- ---------------------------------------------------------------
create or replace function public.jadikuda_submit(
  p_name text, p_score integer, p_time numeric, p_distance numeric
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_name   text := initcap(lower(btrim(coalesce(p_name, ''))));
  v_key    text := lower(btrim(coalesce(p_name, '')));
  v_rows   integer;
  v_best   public.jadikuda_leaderboard%rowtype;
  v_rank   integer;
  v_total  integer;
  v_cutoff integer;
begin
  -- validasi dasar (bukan anti-curang total, cukup untuk game hiburan)
  if v_key !~ '^[[:alpha:]]{1,14}$' then
    raise exception 'nama tidak valid';
  end if;
  if p_score is null or p_score < 0 or p_score > 50000 then
    raise exception 'skor tidak valid';
  end if;
  if p_time is null or p_time < 10 or p_time > 7200 then
    raise exception 'waktu tidak valid';
  end if;
  if p_distance is null or p_distance < 20 then
    raise exception 'belum sampai finish';
  end if;

  insert into public.jadikuda_leaderboard as t (name_key, name, score, time_s)
  values (v_key, v_name, p_score, round(p_time, 2))
  on conflict (name_key) do update
    set name = excluded.name,
        score = excluded.score,
        time_s = excluded.time_s,
        updated_at = now()
    where excluded.score > t.score
       or (excluded.score = t.score and excluded.time_s < t.time_s);
  get diagnostics v_rows = row_count;   -- 1 = tercatat / diganti, 0 = skor lama lebih tinggi

  select * into v_best from public.jadikuda_leaderboard where name_key = v_key;

  select 1 + count(*) into v_rank
  from public.jadikuda_leaderboard
  where score > v_best.score
     or (score = v_best.score and time_s < v_best.time_s);

  select count(*) into v_total from public.jadikuda_leaderboard;

  select score into v_cutoff
  from public.jadikuda_leaderboard
  order by score desc, time_s asc
  offset 9 limit 1;

  return jsonb_build_object(
    'improved', v_rows > 0,
    'rank', v_rank,
    'total', v_total,
    'in_top', v_rank <= 10,
    'best_score', v_best.score,
    'best_time', v_best.time_s,
    'cutoff_score', v_cutoff          -- skor peringkat 10 (null kalau belum ada 10 orang)
  );
end;
$$;

-- ---------------------------------------------------------------
-- 10 besar
-- ---------------------------------------------------------------
create or replace function public.jadikuda_top()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', r.rank, 'name', r.name, 'key', r.name_key,
           'score', r.score, 'time', r.time_s) order by r.rank), '[]'::jsonb)
  from (
    select row_number() over (order by score desc, time_s asc) as rank,
           name, name_key, score, time_s
    from public.jadikuda_leaderboard
    order by score desc, time_s asc
    limit 10
  ) r;
$$;

revoke all on function public.jadikuda_submit(text, integer, numeric, numeric) from public;
revoke all on function public.jadikuda_top() from public;
grant execute on function public.jadikuda_submit(text, integer, numeric, numeric) to anon, authenticated;
grant execute on function public.jadikuda_top() to anon, authenticated;

commit;
