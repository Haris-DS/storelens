-- Sign-up approval: new accounts can wait for an admin (pending) or be declined (rejected).
-- Existing accounts keep their status (active/suspended).
ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE "UserStatus" ADD VALUE IF NOT EXISTS 'rejected';
