-- À exécuter UNE SEULE FOIS dans Supabase > SQL Editor (avant de déployer le nouveau code)
-- Permet d'épingler plusieurs chansons (punaise orange à côté du cœur, en tête de l'accueil).
alter table chansons add column if not exists epinglee boolean not null default false;
-- Si une version précédente limitait à une seule chanson épinglée, on lève cette limite
drop index if exists chansons_une_seule_epinglee;
