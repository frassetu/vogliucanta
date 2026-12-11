-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor.
-- Garde l'ancienne version de toute chanson SUPPRIMÉE, ou dont les paroles / traduction / titre /
-- artiste / album sont MODIFIÉS (y compris par un import). Tout reste récupérable depuis l'appli
-- (menu ☰ > Sguassati). Les simples changements de nombre de vues ne sont pas enregistrés.
create table if not exists chansons_historique (
  hid bigserial primary key,
  operation text not null,
  change_le timestamptz not null default now(),
  ancien jsonb not null
);
alter table chansons_historique enable row level security;

create or replace function log_chansons() returns trigger
language plpgsql security definer as $$
begin
  insert into chansons_historique(operation, ancien) values (TG_OP, to_jsonb(OLD));
  return null;
end $$;

drop trigger if exists trg_chansons_update on chansons;
create trigger trg_chansons_update after update on chansons
for each row when (
  old.paroles is distinct from new.paroles or old.traduction is distinct from new.traduction
  or old.titre is distinct from new.titre or old.artiste is distinct from new.artiste
  or old.album is distinct from new.album)
execute function log_chansons();

drop trigger if exists trg_chansons_delete on chansons;
create trigger trg_chansons_delete after delete on chansons
for each row execute function log_chansons();
