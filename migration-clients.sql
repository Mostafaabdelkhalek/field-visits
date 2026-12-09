-- Run once in Supabase > SQL Editor
alter table clients add column if not exists segment text;
alter table clients add column if not exists farm_types text[] default '{}';
alter table clients add column if not exists governorate text;
alter table clients add column if not exists consultant text;
alter table clients add column if not exists classification text;
alter table clients add column if not exists pot_feed_mill numeric;
alter table clients add column if not exists pot_broiler numeric;
alter table clients add column if not exists pot_layer numeric;
alter table clients add column if not exists pot_breeder numeric;

-- old clients: keep them visible under the closest new type
update clients set segment = case
  when client_type ilike '%mill%' then 'Feed mill'
  when client_type ilike '%distrib%' then 'Distributor'
  when client_type ilike '%consult%' or client_type ilike '%doctor%' then 'Consultant'
  when client_type is not null then 'Farm' end
where segment is null;
update clients set farm_types = '{}' where farm_types is null;

notify pgrst, 'reload schema';
