-- MyFit Tracker – Storage buckets (private) for avatars and uploaded Excel files.
-- Objects are stored under "<user_id>/<file>" and only the owner can access them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('imports', 'imports', false, 5242880, array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'])
on conflict (id) do nothing;

create policy "own files: read" on storage.objects for select to authenticated
  using (bucket_id in ('avatars', 'imports') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files: insert" on storage.objects for insert to authenticated
  with check (bucket_id in ('avatars', 'imports') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files: update" on storage.objects for update to authenticated
  using (bucket_id in ('avatars', 'imports') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own files: delete" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'imports') and (storage.foldername(name))[1] = auth.uid()::text);
