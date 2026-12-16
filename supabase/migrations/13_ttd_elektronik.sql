-- Data lahir & jenis kelamin sesuai KTP, dan persetujuan pemilik atas kontrak (tanda tangan elektronik).
alter table pegawai add column if not exists tempat_lahir text;
alter table pegawai add column if not exists tgl_lahir date;
alter table pegawai add column if not exists jenis_kelamin text check (jenis_kelamin in ('L','P'));
alter table kontrak add column if not exists owner_setuju_at timestamptz;
alter table kontrak add column if not exists owner_oleh text;
