-- Stage 2: private bucket for product photos.
-- Photos are stored as <shop id>/<file>.jpg and only members of that shop
-- can see or change them. Nothing is public.
-- Run this after 0001_stage2_core.sql.

insert into storage.buckets (id, name, public)
values ('product-photos', 'product-photos', false)
on conflict (id) do update set public = false;

create policy "photos_select" on storage.objects for select to authenticated
  using (bucket_id = 'product-photos'
    and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "photos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-photos'
    and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "photos_update" on storage.objects for update to authenticated
  using (bucket_id = 'product-photos'
    and public.is_member(((storage.foldername(name))[1])::uuid));

create policy "photos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-photos'
    and public.is_member(((storage.foldername(name))[1])::uuid));
