-- Nomor ID Staf permanen (BGC-0001, BGC-0002, ...), diberikan saat staf selesai daftar ulang / menyetujui kontrak.
-- Dipakai sebagai pengenal staf di semua sistem Batang Garing Coffee (absensi, penggajian, kasir).
create sequence if not exists id_staf_seq start 1;
alter table pegawai add column if not exists id_staf text unique;
create or replace function beri_id_staf(p_id bigint) returns text language plpgsql security definer set search_path = public as $$
declare v text;
begin
  select id_staf into v from pegawai where id = p_id for update;
  if v is null then
    v := 'BGC-' || lpad(nextval('id_staf_seq')::text, 4, '0');
    update pegawai set id_staf = v where id = p_id;
  end if;
  return v;
end $$;
revoke all on function beri_id_staf(bigint) from public, anon, authenticated;
grant execute on function beri_id_staf(bigint) to service_role;
