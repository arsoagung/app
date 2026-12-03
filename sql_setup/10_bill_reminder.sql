-- =====================================================================
--  10_bill_reminder.sql — app Tagihan (bill-reminder)
--  Butuh 00_setup.sql sudah jalan. Aman di-run ulang (idempotent).
--  Anggota (email) dan data tagihan TIDAK disimpan di repo karena repo publik.
--  Kalau 00_setup.sql di-run ulang, jalankan file ini lagi (trigger signup).
-- =====================================================================
begin;

-- Anggota khusus app ini. Anggota di sini TIDAK otomatis boleh buka app lain.
create table if not exists public.bill_reminder_anggota (
  email text primary key,
  nama  text
);
alter table public.bill_reminder_anggota enable row level security;
-- tanpa policy: dikelola lewat SQL Editor saja

create or replace function public.bill_reminder_boleh()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bill_reminder_anggota
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

-- pendaftaran akun baru: boleh kalau ada di whitelist utama ATAU anggota app ini
create or replace function public.block_non_whitelisted_signup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.app_whitelist where lower(email) = lower(new.email))
     and not exists (select 1 from public.bill_reminder_anggota where lower(email) = lower(new.email)) then
    raise exception 'Email % tidak diizinkan', new.email;
  end if;
  return new;
end;
$$;

-- data dipakai bersama semua anggota
create table if not exists public.bill_reminder_tagihan (
  id          bigint generated always as identity primary key,
  nama        text not null,
  kategori    text not null default 'Lainnya',
  nominal     bigint not null check (nominal > 0),
  jatuh_tempo int not null check (jatuh_tempo between 1 and 31),   -- 31 = akhir bulan
  siklus      text not null default 'bulanan' check (siklus in ('bulanan','tahunan')),
  bulan       int check (bulan between 1 and 12),
  metode      text not null default 'manual' check (metode in ('manual','autodebit')),
  catatan     text not null default '',
  logo        text not null default '',
  aktif       boolean not null default true,
  mulai       text not null check (mulai ~ '^\d{4}-\d{2}$'),
  created_at  timestamptz not null default now(),
  check (siklus = 'bulanan' or bulan is not null)
);

create table if not exists public.bill_reminder_status (
  tagihan_id bigint not null references public.bill_reminder_tagihan(id) on delete cascade,
  periode    text not null check (periode ~ '^\d{4}-\d{2}$'),
  status     text not null check (status in ('dibayar','dilewati')),
  nominal    bigint not null default 0 check (nominal >= 0),
  tanggal    date not null,
  oleh       text not null default '',
  primary key (tagihan_id, periode)
);

alter table public.bill_reminder_tagihan enable row level security;
alter table public.bill_reminder_status  enable row level security;
drop policy if exists anggota_all on public.bill_reminder_tagihan;
create policy anggota_all on public.bill_reminder_tagihan for all to authenticated
  using (public.bill_reminder_boleh()) with check (public.bill_reminder_boleh());
drop policy if exists anggota_all on public.bill_reminder_status;
create policy anggota_all on public.bill_reminder_status for all to authenticated
  using (public.bill_reminder_boleh()) with check (public.bill_reminder_boleh());
grant select, insert, update, delete on public.bill_reminder_tagihan, public.bill_reminder_status to authenticated;

commit;
