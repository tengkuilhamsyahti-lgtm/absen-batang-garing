-- Email pegawai + laporan absen mingguan otomatis lewat email
alter table pegawai add column if not exists email text;

create table if not exists laporan_kirim (
  id bigint generated always as identity primary key,
  minggu_awal date not null,
  pegawai_id bigint references pegawai(id) on delete cascade,
  email text,
  status text not null,          -- terkirim | gagal
  pesan text,
  waktu timestamptz not null default now()
);
alter table laporan_kirim enable row level security;
create index if not exists laporan_kirim_minggu on laporan_kirim (minggu_awal, pegawai_id);

insert into pengaturan (kunci, nilai) values
  ('laporan_email', '1'),
  ('cron_kunci', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (kunci) do nothing;

-- Setiap Senin 08:00 WIB (01:00 UTC) kirim laporan minggu lalu (Senin–Minggu).
create extension if not exists pg_cron;
select cron.unschedule('laporan-mingguan') where exists (select 1 from cron.job where jobname = 'laporan-mingguan');
select cron.schedule('laporan-mingguan', '0 1 * * 1', $$
  select net.http_post(
    url := 'https://xtgzlyvakmnnsgrujxyz.supabase.co/functions/v1/api',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('aksi_api', 'laporan_mingguan', 'kunci', (select nilai from public.pengaturan where kunci = 'cron_kunci')),
    timeout_milliseconds := 120000
  );
$$);
