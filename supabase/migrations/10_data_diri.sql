-- Data diri pegawai untuk dasar kontrak kerja (data sensitif: hanya bisa dibaca lewat Edge Function oleh admin).
alter table pegawai
  add column if not exists nik text,
  add column if not exists nama_bank text,
  add column if not exists no_rekening text,
  add column if not exists foto_ktp text,
  add column if not exists data_diri_at timestamptz;

-- Bucket privat khusus dokumen (foto KTP). Tanpa policy, hanya service role (Edge Function) yang bisa mengakses.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dokumen', 'dokumen', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];
