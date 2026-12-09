-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor (avant de déployer le nouveau code)
create table if not exists artistes_suivi (
  artiste text primary key,
  verifie_le date not null,
  updated_at timestamptz not null default now()
);
-- Table privée : accessible seulement par le serveur (clé service), jamais par le public.
alter table artistes_suivi enable row level security;
