-- Alur status dihapus: setiap pengajuan yang diinput = realisasi.
-- Kolom `status` dipertahankan (dipakai view rekap_realisasi) tetapi selalu 'dicairkan'.
begin;

-- Cadangan status lama agar bisa dipulihkan
create table if not exists public.cadangan_status_pengajuan as
  select id, status, now() as dicadangkan_pada from public.pengajuan_belanja;
alter table public.cadangan_status_pengajuan enable row level security;

update public.pengajuan_belanja set status = 'dicairkan' where status <> 'dicairkan';
alter table public.pengajuan_belanja alter column status set default 'dicairkan';

create or replace function public.paksa_status_realisasi() returns trigger
language plpgsql as $$
begin
  new.status := 'dicairkan';
  return new;
end $$;

drop trigger if exists trg_paksa_status_realisasi on public.pengajuan_belanja;
create trigger trg_paksa_status_realisasi
  before insert or update on public.pengajuan_belanja
  for each row execute function public.paksa_status_realisasi();

commit;
