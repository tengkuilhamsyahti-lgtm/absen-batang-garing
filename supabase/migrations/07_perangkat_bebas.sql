-- Pegawai boleh absen dari HP / browser mana saja: kunci 1 HP = 1 akun dihapus.
-- device_hash kini hanya info "HP terakhir dipakai", jadi boleh sama untuk beberapa pegawai.
alter table public.pegawai drop constraint if exists pegawai_device_hash_key;
update public.pengaturan set nilai = '0' where kunci = 'hanya_hp';
