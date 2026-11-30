import { requireAdmin } from '@/lib/admin';
import {
  CHECK_CATEGORY_LABELS,
  UpliftRangeSchema,
  formatPercent,
  type UpliftRange,
} from '@storelens/shared';
import { Card, CardContent } from '@storelens/ui';
import { db } from '@/lib/db';
import { UpliftEditor } from './uplift-editor';

export const metadata = { title: 'Admin · Checks & uplift' };

function parseRange(value: unknown): UpliftRange | null {
  const parsed = UpliftRangeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Phase 2 (B1): every check with its code-declared uplift range (from the registry, ADR-015)
 * and the admin override. Overrides win in reports and survive worker re-syncs.
 */
export default async function AdminChecksPage() {
  // Defence in depth: the layout also checks, but layouts are not re-run on every
  // client navigation / RSC request, so each admin page guards itself.
  await requireAdmin();
  const checks = await db().checkDefinition.findMany({
    orderBy: [{ category: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      title: true,
      category: true,
      enabled: true,
      ownerType: true,
      hoursEstimate: true,
      uplift: true,
      upliftOverride: true,
    },
  });
  const withRange = checks.filter((c) => parseRange(c.upliftOverride) ?? parseRange(c.uplift));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {withRange.length} of {checks.length} checks carry a sourced uplift range and therefore show
        revenue estimates. Ranges are relative lifts (0.05 = +5%). Every override needs a source URL
        and a note explaining the derivation — merchants see both.
      </p>
      {checks.map((c) => {
        const code = parseRange(c.uplift);
        const override = parseRange(c.upliftOverride);
        return (
          <Card key={c.id}>
            <CardContent className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{c.id}</code>
                    <span className="text-muted-foreground">
                      {CHECK_CATEGORY_LABELS[c.category]} · {c.ownerType} · {c.hoursEstimate} h
                    </span>
                    {!c.enabled ? (
                      <span className="text-xs text-muted-foreground">(disabled)</span>
                    ) : null}
                  </div>
                  <div className="mt-1 font-medium">{c.title}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Code range:{' '}
                    {code
                      ? `${formatPercent(code.low)}–${formatPercent(code.high)} ${code.metric} — ${code.source.note}`
                      : 'none (no estimate shown)'}
                  </div>
                </div>
                <UpliftEditor checkId={c.id} initial={override} />
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
