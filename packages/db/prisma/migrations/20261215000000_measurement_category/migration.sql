-- Analytics, heatmap and A/B-testing readiness checks.
ALTER TYPE "CheckCategory" ADD VALUE IF NOT EXISTS 'measurement';
