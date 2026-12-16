-- Catatan absen / permintaan yang gagal (pesan error yang dilihat pegawai + error di HP), untuk mencari penyebab gagal absen.
create table if not exists log_gagal (
  id bigint generated always as identity primary key,
  waktu timestamptz not null default now(),
  aksi text, pesan text, token_hash text, ip text, ua text, info jsonb
);
alter table log_gagal enable row level security;
create index if not exists log_gagal_waktu on log_gagal (waktu desc);
