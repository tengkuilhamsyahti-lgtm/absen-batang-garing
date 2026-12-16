-- Daftar ulang & kontrak kerja digital (PDF dikirim ke email staf, arsip di panel admin).
alter table pegawai
  add column if not exists alamat text,
  add column if not exists jabatan text,
  add column if not exists gaji text;

create table if not exists kontrak (
  id bigint generated always as identity primary key,
  pegawai_id bigint not null references pegawai(id) on delete cascade,
  periode text not null,
  disetujui_at timestamptz not null default now(),
  data jsonb,
  file_pdf text,
  email text,
  email_status text,
  email_pesan text,
  ip text,
  ua text,
  unique (pegawai_id, periode)
);
alter table kontrak enable row level security;

insert into pengaturan (kunci, nilai) values
  ('kontrak_buka', '1'),
  ('kontrak_mulai', '2027-01-31'),
  ('kontrak_periode', '2027'),
  ('kontrak_pemilik', ''),
  ('kontrak_judul', 'PERJANJIAN KERJA'),
  ('kontrak_teks', ''),
  ('peraturan_teks', '')
on conflict (kunci) do nothing;

-- PDF kontrak disimpan di bucket privat "dokumen".
update storage.buckets set allowed_mime_types = array['image/jpeg', 'application/pdf'], file_size_limit = 5242880 where id = 'dokumen';
