-- Pochette Personal Finance — Splits & IOUs Migration (v4)
-- Adds iou_people, iou_items, and iou_settlements with strict RLS and sync_guard_versioned_row triggers.

CREATE TABLE IF NOT EXISTS public.iou_people (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS public.iou_items (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  person_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('owed_to_me', 'i_owe')),
  source_transaction_id TEXT,
  original_amount_minor BIGINT NOT NULL CHECK (original_amount_minor > 0),
  remaining_amount_minor BIGINT NOT NULL CHECK (remaining_amount_minor >= 0),
  currency_code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open', 'partial', 'settled', 'written_off')),
  occurred_at TIMESTAMPTZ NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS public.iou_settlements (
  id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  iou_item_id TEXT NOT NULL,
  settlement_transaction_id TEXT,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency_code TEXT NOT NULL,
  applied_to_iou_minor BIGINT NOT NULL CHECK (applied_to_iou_minor > 0),
  exchange_rate DOUBLE PRECISION CHECK (exchange_rate IS NULL OR exchange_rate > 0),
  kind TEXT NOT NULL CHECK (kind IN ('payment', 'offset', 'write_off')),
  occurred_at TIMESTAMPTZ NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  server_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_iou_people_user_server_updated ON public.iou_people (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_iou_items_user_server_updated ON public.iou_items (user_id, server_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_iou_settlements_user_server_updated ON public.iou_settlements (user_id, server_updated_at DESC);

ALTER TABLE public.iou_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iou_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iou_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "iou_people_user_isolation" ON public.iou_people;
CREATE POLICY "iou_people_user_isolation" ON public.iou_people
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "iou_items_user_isolation" ON public.iou_items;
CREATE POLICY "iou_items_user_isolation" ON public.iou_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "iou_settlements_user_isolation" ON public.iou_settlements;
CREATE POLICY "iou_settlements_user_isolation" ON public.iou_settlements
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

REVOKE ALL ON TABLE public.iou_people, public.iou_items, public.iou_settlements FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.iou_people, public.iou_items, public.iou_settlements TO authenticated;

DROP TRIGGER IF EXISTS trg_sync_guard_iou_people ON public.iou_people;
CREATE TRIGGER trg_sync_guard_iou_people
  BEFORE INSERT OR UPDATE ON public.iou_people
  FOR EACH ROW EXECUTE FUNCTION public.sync_guard_versioned_row();

DROP TRIGGER IF EXISTS trg_sync_guard_iou_items ON public.iou_items;
CREATE TRIGGER trg_sync_guard_iou_items
  BEFORE INSERT OR UPDATE ON public.iou_items
  FOR EACH ROW EXECUTE FUNCTION public.sync_guard_versioned_row();

DROP TRIGGER IF EXISTS trg_sync_guard_iou_settlements ON public.iou_settlements;
CREATE TRIGGER trg_sync_guard_iou_settlements
  BEFORE INSERT OR UPDATE ON public.iou_settlements
  FOR EACH ROW EXECUTE FUNCTION public.sync_guard_versioned_row();
