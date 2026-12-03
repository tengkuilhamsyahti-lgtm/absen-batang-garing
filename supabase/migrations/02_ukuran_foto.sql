create or replace function public.ukuran_foto()
returns json language sql security definer set search_path = public, storage as $$
  select json_build_object(
    'foto_bytes', coalesce((select sum((metadata->>'size')::bigint) from storage.objects where bucket_id = 'foto'), 0),
    'foto_jumlah', (select count(*) from storage.objects where bucket_id = 'foto'),
    'db_bytes', pg_database_size(current_database()));
$$;
revoke all on function public.ukuran_foto() from public, anon, authenticated;
grant execute on function public.ukuran_foto() to service_role;
