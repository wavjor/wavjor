-- Profile Avatar Upload V1 — Settings/Alerts/Radar/Reliability Master Pass,
-- Part 2. `public.profiles.avatar_url` already existed (schema had it, no
-- write path ever used it — the Settings UI showed a permanently-disabled
-- "Upload photo" button). This migration adds the ONE piece of real
-- infrastructure that was actually missing: a Supabase Storage bucket +
-- RLS policies for it. Additive/reversible: creates a new bucket and four
-- new policies, touches no existing table/column/row.
--
-- Path convention: `avatars/{auth.uid()}/avatar.<ext>` — one object per
-- user (re-upload overwrites via `upsert: true` at the application layer,
-- so no orphaned old files accumulate). `storage.foldername(name)` splits
-- the object path on `/`, so `[1]` is the first path segment after the
-- bucket root — comparing that to `auth.uid()::text` is what makes this a
-- real per-user boundary: User A can list/read every avatar (public bucket,
-- avatars are not sensitive data — same as GitHub/Slack), but can only
-- insert/update/delete objects under their OWN uid folder. Never globally
-- writable.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152, -- 2 MB — generous for a profile photo, cheap to store/serve, conservative against abuse
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "Avatar images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "Users can upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can replace their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can remove their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
