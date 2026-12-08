-- Daily request counts for the web AI features (SR-08 budget and usage log). Additive only.
CREATE TABLE "AiUsage" (
    "day" DATE NOT NULL,
    "feature" VARCHAR(32) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("day","feature")
);

-- Row level security (every table; the app connects with a privileged role).
ALTER TABLE "AiUsage" ENABLE ROW LEVEL SECURITY;
