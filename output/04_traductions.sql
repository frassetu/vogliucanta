-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor (avant de déployer le nouveau code)
alter table chansons add column if not exists traduction text;
