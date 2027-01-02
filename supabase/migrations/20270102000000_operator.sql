-- Akun yang terdaftar di "operator" dibatasi pada penugasannya. Akun lain tetap Admin penuh.
create table if not exists operator (user_id uuid primary key references profiles(id) on delete cascade);
create table if not exists penugasan (
  id bigint generated always as identity primary key,
  user_id uuid not null references operator(user_id) on delete cascade,
  pptk_id uuid references pejabat_skpd(id) on delete cascade,
  sub_kegiatan_id uuid references sub_kegiatan(id) on delete cascade,
  check (num_nonnulls(pptk_id, sub_kegiatan_id) = 1)
);
create or replace function is_operator() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from operator where user_id = auth.uid()) $$;
create or replace function boleh_dpa(p uuid) returns boolean language sql stable security definer set search_path = public as
$$ select not is_operator() or exists (
  select 1 from dpa d join rekening_belanja r on r.id = d.rekening_id
  join penugasan t on t.user_id = auth.uid() and (t.pptk_id = d.pptk_id or t.sub_kegiatan_id = r.sub_kegiatan_id)
  where d.id = p) $$;

do $$ declare t text; begin
  foreach t in array array['operator','penugasan'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists akses on %I', t);
    execute format('create policy akses on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
  foreach t in array array['dpa:id','pengajuan_belanja:dpa_id','anggaran_kas:dpa_id'] loop
    execute format('drop policy if exists batas_operator on %I', split_part(t,':',1));
    execute format('create policy batas_operator on %I as restrictive for all to authenticated using (boleh_dpa(%I)) with check (boleh_dpa(%I))', split_part(t,':',1), split_part(t,':',2), split_part(t,':',2));
  end loop;
  for t in select c.table_name from information_schema.columns c join information_schema.tables x using (table_schema, table_name)
    where c.table_schema = 'public' and c.column_name = 'pengajuan_id' and x.table_type = 'BASE TABLE' loop
    execute format('drop policy if exists batas_operator on %I', t);
    execute format('create policy batas_operator on %I as restrictive for all to authenticated using (pengajuan_id is null or exists (select 1 from pengajuan_belanja p where p.id = pengajuan_id))', t);
  end loop;
end $$;

-- Operator tidak boleh mengubah pagu, master, atau hak akses (termasuk lewat fungsi database).
create or replace function tolak_operator() returns trigger language plpgsql as
$$ begin if is_operator() then raise exception 'Hanya Admin yang boleh mengubah data ini'; end if; return coalesce(new, old); end $$;
do $$ declare t text; begin
  foreach t in array array['dpa','rekening_belanja','sub_kegiatan','kegiatan','program','pejabat_skpd','profiles','operator','penugasan'] loop
    execute format('drop trigger if exists tolak_operator on %I', t);
    execute format('create trigger tolak_operator before insert or update or delete on %I for each row execute function tolak_operator()', t);
  end loop;
end $$;
