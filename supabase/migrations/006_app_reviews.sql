-- Pochette Personal Finance — App Reviews & User Feedback Migration (v6)
-- Adds public.app_reviews table + private review-screenshots storage bucket with strict RLS.

CREATE TABLE IF NOT EXISTS public.app_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  topic TEXT NOT NULL DEFAULT 'general' CHECK (topic IN ('general', 'feature', 'design', 'bug')),
  title TEXT CHECK (title IS NULL OR char_length(title) <= 120),
  comment TEXT NOT NULL CHECK (char_length(trim(comment)) >= 1 AND char_length(comment) <= 2000),
  display_name TEXT CHECK (display_name IS NULL OR char_length(display_name) <= 80),
  allow_public_testimonial BOOLEAN NOT NULL DEFAULT FALSE,
  screenshot_path TEXT CHECK (screenshot_path IS NULL OR char_length(screenshot_path) <= 300),
  app_version TEXT CHECK (app_version IS NULL OR char_length(app_version) <= 40),
  platform TEXT CHECK (platform IS NULL OR char_length(platform) <= 40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_reviews_user_created
  ON public.app_reviews (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_app_reviews_created
  ON public.app_reviews (created_at DESC);

ALTER TABLE public.app_reviews ENABLE ROW LEVEL SECURITY;

-- Authenticated users can submit reviews tagged with their own user_id
DROP POLICY IF EXISTS "app_reviews_auth_insert" ON public.app_reviews;
CREATE POLICY "app_reviews_auth_insert" ON public.app_reviews
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Guest / signed-out users can submit anonymous reviews (write-only, user_id must be NULL)
DROP POLICY IF EXISTS "app_reviews_anon_insert" ON public.app_reviews;
CREATE POLICY "app_reviews_anon_insert" ON public.app_reviews
  FOR INSERT TO anon
  WITH CHECK (user_id IS NULL AND screenshot_path IS NULL);

-- Authenticated users can view, update, and delete only their own reviews
DROP POLICY IF EXISTS "app_reviews_auth_select_own" ON public.app_reviews;
CREATE POLICY "app_reviews_auth_select_own" ON public.app_reviews
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "app_reviews_auth_update_own" ON public.app_reviews;
CREATE POLICY "app_reviews_auth_update_own" ON public.app_reviews
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "app_reviews_auth_delete_own" ON public.app_reviews;
CREATE POLICY "app_reviews_auth_delete_own" ON public.app_reviews
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.app_reviews FROM PUBLIC;
GRANT INSERT ON TABLE public.app_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_reviews TO authenticated;

-- Private storage bucket for optional review screenshots (5 MB max, images only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'review-screenshots',
  'review-screenshots',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "review_screenshots_auth_insert" ON storage.objects;
CREATE POLICY "review_screenshots_auth_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'review-screenshots'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "review_screenshots_auth_select_own" ON storage.objects;
CREATE POLICY "review_screenshots_auth_select_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'review-screenshots'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "review_screenshots_auth_delete_own" ON storage.objects;
CREATE POLICY "review_screenshots_auth_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'review-screenshots'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
