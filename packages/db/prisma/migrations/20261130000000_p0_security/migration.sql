-- P0 security (2026-11-30)
--
-- 1. Lock every table out of Supabase's auto-generated Data API (PostgREST).
--    The app never uses the Data API: web and worker connect through Prisma as the table owner,
--    which bypasses RLS (owners are exempt unless FORCE ROW LEVEL SECURITY is set). Without
--    this, anyone holding the public anon key could read/write tables such as "Lead" or
--    "User" through https://<project>.supabase.co/rest/v1/… if the default grants are in place.
--    RLS is enabled with NO policies (deny all for non-owner roles), and the anon/authenticated
--    roles lose their table grants. The role checks keep this migration valid on plain
--    Postgres (local dev, CI), where those roles do not exist.
--
--    Every table created by a LATER migration must enable RLS itself
--    (enforced by packages/db/test/rls.test.ts).

DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated';
  END IF;
END $$;

-- 2. Lead submissions are rate-limited by the submitter's IP (hashed, ADR-005). Previously the
--    limit joined through the audit creator's IP, so leads without an audit were never limited.
ALTER TABLE "Lead" ADD COLUMN "ipHash" TEXT;
CREATE INDEX "Lead_ipHash_createdAt_idx" ON "Lead"("ipHash", "createdAt");
