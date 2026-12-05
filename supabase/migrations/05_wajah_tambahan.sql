-- Acuan wajah tambahan (selfie absen yang sangat cocok), maks 5, agar verifikasi lebih peka.
alter table pegawai add column if not exists wajah_tambahan jsonb not null default '[]'::jsonb;
insert into pengaturan (kunci, nilai) values ('wajah_ambang', '0.6')
  on conflict (kunci) do update set nilai = excluded.nilai;
