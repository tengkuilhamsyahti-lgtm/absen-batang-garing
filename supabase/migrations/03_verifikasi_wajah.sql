-- Verifikasi wajah: acuan wajah pegawai (dari selfie pendaftaran) dan hasil pencocokan setiap absen.
alter table public.pegawai
  add column if not exists wajah real[],          -- vektor wajah 128 angka (face-api), bukan foto
  add column if not exists foto_wajah text,       -- path foto acuan di bucket "foto" (folder wajah/)
  add column if not exists wajah_at timestamptz;

alter table public.absensi
  add column if not exists wajah_skor_masuk real,  -- jarak vektor; makin kecil makin mirip
  add column if not exists wajah_skor_pulang real,
  add column if not exists wajah_flag_masuk text,  -- diisi bila perlu diperiksa admin
  add column if not exists wajah_flag_pulang text;

insert into public.pengaturan (kunci, nilai) values ('wajah_cek', '1'), ('wajah_ambang', '0.55')
on conflict (kunci) do nothing;
