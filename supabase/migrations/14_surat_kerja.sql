-- Surat Keterangan Kerja: terbit otomatis setelah kontrak disetujui staf dan pemilik.
-- tgl_mulai_kerja = tanggal staf benar-benar mulai bekerja (bisa jauh sebelum kontrak / sebelum terdaftar di aplikasi).
-- tgl_mulai_oleh  = 'staf' (diisi staf, belum dipastikan) atau 'admin' (dipastikan pemilik, tidak bisa diubah staf lagi).
alter table pegawai add column if not exists tgl_mulai_kerja date;
alter table pegawai add column if not exists tgl_mulai_oleh text check (tgl_mulai_oleh in ('staf','admin'));

-- Satu surat per kontrak. Nomor surat memakai id, jadi nomor yang pernah terbit tidak pernah dipakai ulang.
create table if not exists surat_kerja (
  id bigint generated always as identity primary key,
  pegawai_id bigint not null references pegawai(id) on delete cascade,
  kontrak_id bigint not null unique references kontrak(id) on delete cascade,
  nomor text unique,
  terbit_at timestamptz not null default now(),
  terbit_oleh text,
  data jsonb,
  file_pdf text
);
create index if not exists surat_kerja_pegawai_idx on surat_kerja (pegawai_id);
alter table surat_kerja enable row level security;
