-- ============================================================================
-- Rollback Strategy for 004_shared_pochettes.sql
--
-- WARNING: Execute ONLY before shared workspaces contain multi-user production
-- records, OR after exporting any shared workspace data first.
-- Personal workspace records are fully preserved and restored to (user_id, id).
-- ============================================================================

BEGIN;

-- 1. Guard: abort rollback if active multi-member shared workspaces exist
DO $$
DECLARE
  v_shared_count INTEGER;
BEGIN
  SELECT COUNT(*)::INTEGER INTO v_shared_count
  FROM public.workspaces
  WHERE is_personal = FALSE AND deleted_at IS NULL;

  IF v_shared_count > 0 THEN
    RAISE EXCEPTION 'Rollback blocked: % active shared workspace(s) exist. Archive/export them before rolling back.', v_shared_count;
  END IF;
END
$$;

-- 2. Drop workspace RPCs and helper triggers
DROP TRIGGER IF EXISTS trg_guard_tx_workspace_mutation ON public.transactions;
DROP FUNCTION IF EXISTS public.guard_workspace_financial_mutation();
DROP FUNCTION IF EXISTS public.reset_workspace_ledger(UUID, TEXT);
DROP FUNCTION IF EXISTS public.select_active_plus_workspace(UUID);
DROP FUNCTION IF EXISTS public.transfer_workspace_ownership(UUID, UUID);
DROP FUNCTION IF EXISTS public.leave_workspace(UUID);
DROP FUNCTION IF EXISTS public.remove_workspace_member(UUID, UUID);
DROP FUNCTION IF EXISTS public.update_workspace_member_permissions(UUID, UUID, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.revoke_workspace_invitation(UUID);
DROP FUNCTION IF EXISTS public.accept_workspace_invitation(TEXT);
DROP FUNCTION IF EXISTS public.preview_workspace_invitation(TEXT);
DROP FUNCTION IF EXISTS public.create_workspace_invitation(UUID, TEXT, TEXT, JSONB, INTEGER);
DROP FUNCTION IF EXISTS public.create_shared_workspace(TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.ensure_personal_workspace(TEXT);

-- 3. Drop split/settlement & workspace-specific tables
DROP TABLE IF EXISTS public.expense_split_participants CASCADE;
DROP TABLE IF EXISTS public.expense_splits CASCADE;
DROP TABLE IF EXISTS public.expense_settlements CASCADE;
DROP TABLE IF EXISTS public.workspace_sync_state CASCADE;
DROP TABLE IF EXISTS public.workspace_member_preferences CASCADE;
DROP TABLE IF EXISTS public.workspace_activity CASCADE;
DROP TABLE IF EXISTS public.workspace_invitations CASCADE;
DROP TABLE IF EXISTS public.workspace_members CASCADE;

-- 4. Restore per-user RLS policies on existing 10 tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'categories', 'accounts', 'exchange_rates', 'vehicles', 'savings_goals',
    'recurring_rules', 'transactions', 'budgets', 'goal_contributions', 'recurring_occurrences'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_ws_select', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_ws_insert', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_ws_update', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_ws_delete', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      tbl || '_user_isolation', tbl
    );
  END LOOP;
END
$$;

DROP FUNCTION IF EXISTS public.can_write_workspace(UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.can_read_workspace(UUID, UUID);
DROP FUNCTION IF EXISTS public.workspace_is_writable(UUID);
DROP FUNCTION IF EXISTS public.workspace_active_member_count(UUID);
DROP FUNCTION IF EXISTS public.get_effective_user_tier(UUID);

-- Note: Keep workspace_id columns until verified safe, or restore composite (user_id, id) PKs/FKs
-- from a pre-migration snapshot if a full structural revert is required.

COMMIT;
