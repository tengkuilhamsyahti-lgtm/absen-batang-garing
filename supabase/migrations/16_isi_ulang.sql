-- Admin menolak data diri staf (mis. nama tidak sesuai KTP) dan meminta staf mengisinya ulang.
-- Isi: { at, alasan, foto (true = KTP wajib difoto ulang), nama_lama, oleh }. Kosong = tidak ada permintaan.
alter table pegawai add column if not exists isi_ulang jsonb;
