-- Arsip persuratan Batang Garing Coffee (menu Arsip Surat di panel admin).
-- Menyimpan surat keluar (dibuat di sistem atau diunggah), surat masuk, dan slip gaji dari aplikasi Penggajian.
-- Perjanjian kerja tetap di tabel "kontrak" dan ikut ditampilkan di menu Arsip Surat.
create table if not exists public.surat (
  id bigint generated always as identity primary key,
  jenis text not null check (jenis in ('keluar', 'masuk', 'gaji')),
  kategori text not null default '',
  nomor text not null default '',
  tanggal date not null,
  perihal text not null default '',
  tujuan text not null default '',            -- surat keluar: kepada; surat masuk: dari; slip gaji: nama staf
  lampiran text not null default '',
  isi text,                                   -- isi surat bila dibuat di sistem (dipakai untuk membuat ulang PDF)
  pegawai_id bigint references public.pegawai(id) on delete set null,
  periode text,                               -- slip gaji: YYYY-MM
  file_path text,                             -- di bucket privat "dokumen"
  file_nama text,
  file_tipe text,
  file_ukuran integer,
  data jsonb,
  sumber text not null default 'admin' check (sumber in ('admin', 'penggajian')),
  dibuat_oleh text,
  created_at timestamptz not null default now(),
  diubah_at timestamptz
);
create unique index if not exists surat_nomor_keluar_uq on public.surat (nomor) where jenis = 'keluar';
create index if not exists surat_tanggal_idx on public.surat (jenis, tanggal desc);
create index if not exists surat_pegawai_idx on public.surat (pegawai_id);
-- Satu slip gaji dan satu slip THR per staf per bulan.
create unique index if not exists surat_slip_uq on public.surat (pegawai_id, kategori, periode) where jenis = 'gaji' and pegawai_id is not null;
alter table public.surat enable row level security;
-- Sengaja tanpa policy: hanya Edge Function (service role) yang boleh membaca/menulis.

insert into public.pengaturan (kunci, nilai) values
  ('surat_kode', 'BGC'),
  ('surat_kota', ''),
  ('surat_penanda_jabatan', 'Pemilik')
on conflict (kunci) do nothing;

-- Arsip surat menerima PDF dan foto (JPEG) sampai 5 MB di bucket "dokumen".
update storage.buckets set allowed_mime_types = array['image/jpeg', 'application/pdf'], file_size_limit = 5242880 where id = 'dokumen';
