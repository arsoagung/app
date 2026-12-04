-- =====================================================================
--  11_bill_reminder_rencana.sql — menu Rencana di app Tagihan
--  Butuh 10_bill_reminder.sql sudah jalan. Aman di-run ulang.
--  Hanya menambah kolom, tidak menghapus data.
-- =====================================================================
begin;

-- nominal bertahap (mis. KPR): [{"mulai":"2027-06","nominal":4600000}]
alter table public.bill_reminder_tagihan add column if not exists tahapan jsonb not null default '[]'::jsonb;
-- bulan terakhir ditagih (mis. cicilan lunas), kosong = terus berjalan
alter table public.bill_reminder_tagihan add column if not exists selesai text check (selesai ~ '^\d{4}-\d{2}$');
-- nominal rencana yang dibekukan saat tagihan ditandai dibayar / dilewati
alter table public.bill_reminder_status add column if not exists rencana bigint check (rencana >= 0);

-- status yang sudah ada: pakai nominal tagihan saat ini
update public.bill_reminder_status s set rencana = t.nominal
  from public.bill_reminder_tagihan t
  where s.tagihan_id = t.id and s.rencana is null;

commit;
