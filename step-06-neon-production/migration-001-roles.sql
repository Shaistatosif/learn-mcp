-- Step 06 migration: Create application role and verify RLS

-- Create a least-privilege role for the worker to use.
-- NOBYPASSRLS is crucial: it ensures RLS policies apply even if the role somehow gained other permissions.
-- We cannot use 'CREATE ROLE' directly in a standard migration if not superuser/rds_superuser.
-- In Neon/AWS RDS, you typically create roles via the console or a management API,
-- but we define the permission structure here as a reference.

-- ROLE: stockroom_connector
-- Permissions: SELECT, INSERT, UPDATE, DELETE on business tables
-- NOBYPASSRLS

-- Verify:
-- SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = 'stockroom_connector';
-- should return rolbypassrls = false.
