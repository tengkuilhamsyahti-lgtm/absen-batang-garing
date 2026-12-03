create extension if not exists pgcrypto with schema extensions;

create table public.pegawai (
  id bigint generated always as identity primary key,
  nama text not null,
  nip text not null default '',
  no_hp text not null default '',
  kode text unique,
  device_hash text unique,
  device_info text,
  device_at timestamptz,
  aktif boolean not null default true,
  pending boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.absensi (
  id bigint generated always as identity primary key,
  pegawai_id bigint not null references public.pegawai(id) on delete cascade,
  tanggal date not null,
  status text not null default 'Hadir',
  jam_masuk time, jam_pulang time,
  keterangan text not null default '',
  shift text, jadwal_masuk text, jadwal_pulang text,
  foto_masuk text, foto_pulang text,
  lat_masuk double precision, lng_masuk double precision, akurasi_masuk double precision, jarak_masuk double precision,
  lat_pulang double precision, lng_pulang double precision, akurasi_pulang double precision, jarak_pulang double precision,
  gps_flag_masuk text, gps_flag_pulang text,
  ip_masuk text, ip_pulang text,
  unique (pegawai_id, tanggal)
);
create index absensi_tanggal_idx on public.absensi (tanggal);

create table public.pengaturan (kunci text primary key, nilai text);

create table public.admin_akun (
  id bigint generated always as identity primary key,
  username text not null unique,
  pass_hash text not null,
  created_at timestamptz not null default now()
);

create table public.sesi (
  token_hash text primary key,
  peran text not null check (peran in ('admin','pegawai')),
  ref_id bigint not null,
  kadaluarsa timestamptz not null
);
create index sesi_ref_idx on public.sesi (peran, ref_id);

create table public.login_gagal (ip text not null, waktu timestamptz not null default now());
create index login_gagal_idx on public.login_gagal (ip, waktu);

alter table public.pegawai enable row level security;
alter table public.absensi enable row level security;
alter table public.pengaturan enable row level security;
alter table public.admin_akun enable row level security;
alter table public.sesi enable row level security;
alter table public.login_gagal enable row level security;
-- Sengaja tanpa policy: hanya Edge Function (service role) yang boleh membaca/menulis.

-- Password admin di-hash dengan bcrypt (pgcrypto); hanya service role yang boleh memanggil.
create or replace function public.admin_set_password(p_username text, p_password text)
returns void language sql security definer set search_path = public, extensions as $$
  insert into admin_akun (username, pass_hash) values (lower(p_username), crypt(p_password, gen_salt('bf', 10)))
  on conflict (username) do update set pass_hash = excluded.pass_hash;
$$;
create or replace function public.admin_cek(p_username text, p_password text)
returns bigint language sql security definer set search_path = public, extensions as $$
  select id from admin_akun where username = lower(p_username) and pass_hash = crypt(p_password, pass_hash);
$$;
create or replace function public.admin_ganti_password(p_id bigint, p_password text)
returns void language sql security definer set search_path = public, extensions as $$
  update admin_akun set pass_hash = crypt(p_password, gen_salt('bf', 10)) where id = p_id;
$$;
revoke all on function public.admin_set_password(text, text) from public, anon, authenticated;
revoke all on function public.admin_cek(text, text) from public, anon, authenticated;
revoke all on function public.admin_ganti_password(bigint, text) from public, anon, authenticated;
grant execute on function public.admin_set_password(text, text) to service_role;
grant execute on function public.admin_cek(text, text) to service_role;
grant execute on function public.admin_ganti_password(bigint, text) to service_role;

insert into public.pengaturan (kunci, nilai) values
 ('nama_instansi','Batang Garing'), ('lokasi_nama','Batang Garing'),
 ('lokasi_lat','3.738584'), ('lokasi_lng','98.421916'), ('lokasi_radius','50'),
 ('wajib_lokasi','1'), ('wajib_foto','1'), ('hanya_hp','1'),
 ('daftar_buka','1'), ('daftar_otomatis','0'),
 ('siang_masuk','10:00'), ('siang_pulang','18:00'), ('malam_masuk','18:00'), ('malam_pulang','00:00'),
 ('toleransi_menit','15'), ('hari_kerja','0,1,2,3,4,5,6'), ('jatah_libur','2');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foto', 'foto', false, 3145728, array['image/jpeg']);
