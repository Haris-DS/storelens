-- Platform owner role (payments, pricing, settings, staff roles).
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'superadmin';
