-- Tanda bila jam absen diisi / diubah oleh admin, beserta data asli dari pegawai.
alter table public.absensi add column if not exists diubah_admin_at timestamptz;
alter table public.absensi add column if not exists diubah_admin_oleh text;
alter table public.absensi add column if not exists data_asli jsonb;
