-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor, AVANT de déployer le nouveau code.
-- Ajoute les « Fonti » (auteurs, compositeurs, producteurs) aux chansons.
alter table chansons add column if not exists credits jsonb;
