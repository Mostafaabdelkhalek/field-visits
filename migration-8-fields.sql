-- Run once in Supabase > SQL Editor, BEFORE uploading the new app files.

-- 1) 8 fields on BOTH tables: our products + competitor products
alter table products
  add column if not exists category text,
  add column if not exists family text,
  add column if not exists sub_family text,
  add column if not exists active_ingredient text,
  add column if not exists company text,
  add column if not exists dose text,
  add column if not exists price numeric;

alter table competitor_products
  add column if not exists category text,
  add column if not exists family text,
  add column if not exists sub_family text,
  add column if not exists active_ingredient text,
  add column if not exists company text,
  add column if not exists dose text,
  add column if not exists price numeric;

-- 2) competitor products no longer need a "competitor" parent
alter table competitor_products alter column competitor_id drop not null;

-- 3) move the existing competitor products into the new structure
--    (a) company was auto-filled with the old competitor name, which was really a product group -> clear it
update competitor_products cp set company = null
  from competitors c where c.id = cp.competitor_id and cp.company = c.name;
--    (b) the old competitor name (e.g. "NSP enzymes", "Tributrin") becomes the Family
update competitor_products cp set family = c.name
  from competitors c where c.id = cp.competitor_id and cp.family is null;
--    (c) they are all feed additives for now (edit any that are not)
update competitor_products set category = 'Feed additive' where category is null;

-- 4) refresh the API schema cache
notify pgrst, 'reload schema';
