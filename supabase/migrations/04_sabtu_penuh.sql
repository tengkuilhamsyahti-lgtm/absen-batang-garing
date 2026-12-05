-- Pegawai yang setiap hari Sabtu masuk penuh (pagi sampai malam)
alter table pegawai add column if not exists sabtu_penuh boolean not null default false;
