-- Customers no longer receive step-by-step fix guides (they can hire the StoreLens CRO
-- developer instead). Update the seeded Basic card item that promised "fix guidance".
-- Only replaces the exact original text, so items edited in the admin are left untouched.
UPDATE "Plan"
SET "highlights" = (
  SELECT jsonb_agg(
    CASE
      WHEN elem = to_jsonb('Evidence and fix guidance for every finding'::text)
        THEN to_jsonb('Evidence for every finding, plus expert fixes on request'::text)
      ELSE elem
    END
    ORDER BY ord
  )
  FROM jsonb_array_elements("highlights") WITH ORDINALITY AS t(elem, ord)
)
WHERE "highlights" @> to_jsonb(ARRAY['Evidence and fix guidance for every finding'::text]);
