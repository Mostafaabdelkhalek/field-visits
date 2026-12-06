-- Run once in Supabase > SQL Editor, BEFORE uploading the new app files.
alter table competitor_products
  add column if not exists category text,
  add column if not exists family text,
  add column if not exists sub_family text,
  add column if not exists active_ingredient text,
  add column if not exists company text;

-- Refresh the API schema cache so the new columns are seen immediately
notify pgrst, 'reload schema';
