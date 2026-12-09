import { AlertTriangle, CheckCircle2, CircleDashed, Radar, XCircle } from 'lucide-react';
import type { PixelAudit, PixelRow } from '@storelens/analytics';
import { cn, TableScroller } from '@storelens/ui';
import { DashboardSection, Panel } from './dashboard-sections';

const STATUS: Record<
  PixelRow['status'],
  { label: string; tone: string; Icon: typeof CheckCircle2 }
> = {
  firing: { label: 'Firing', tone: 'text-success', Icon: CheckCircle2 },
  installed: {
    label: 'Installed, silent',
    tone: 'text-warning-foreground dark:text-warning',
    Icon: CircleDashed,
  },
  missing: { label: 'Missing', tone: 'text-destructive', Icon: XCircle },
};

const CATEGORY_LABEL: Record<PixelRow['category'], string> = {
  analytics: 'Analytics',
  ads: 'Ads',
  behaviour: 'Heatmaps',
  testing: 'A/B testing',
  email_sms: 'Email / SMS',
};

/**
 * "Tracking & pixels": each tag's status from evidence — FIRING when we saw its tracking
 * requests while loading the store (incl. Shopify's sandboxed web pixels), INSTALLED when only
 * the script is present, MISSING for essentials with no trace.
 */
export function PixelAuditSection({ audit }: { audit: PixelAudit | null }) {
  return (
    <DashboardSection
      id="pixels"
      icon={<Radar className="h-4 w-4" aria-hidden />}
      eyebrow="Tracking & pixels"
      title={
        audit
          ? `${audit.firingCount} tag${audit.firingCount === 1 ? '' : 's'} firing · ${audit.rows.filter((r) => r.status === 'missing').length} essential missing`
          : 'Tracking & pixels'
      }
      subtitle="We watched the tracking requests each page sent while it loaded — that proves a tag works, including tags installed through Shopify apps that never show up in the page code. Purchase events can only be confirmed with store access."
    >
      {!audit ? (
        <Panel className="p-5 text-sm text-muted-foreground">
          Pixel data is not available for this audit. Re-run the audit to generate it.
        </Panel>
      ) : (
        <div className="space-y-4">
          {audit.issues.length > 0 ? (
            <Panel className="space-y-2 p-4">
              {audit.issues.map((issue) => (
                <p key={issue} className="flex gap-2 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                  {issue}
                </p>
              ))}
            </Panel>
          ) : null}
          <Panel className="overflow-hidden p-0">
            <TableScroller label="Tracking tags table" hintClassName="px-4 pb-3">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">Tag</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">ID</th>
                    <th className="px-4 py-2.5 font-medium">What we saw</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.rows.map((r) => {
                    const s = STATUS[r.status];
                    return (
                      <tr key={r.key} className="border-b border-border/60 last:border-0 align-top">
                        <td className="px-4 py-3">
                          <div className="font-medium">{r.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {CATEGORY_LABEL[r.category]}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn('inline-flex items-center gap-1.5 font-medium', s.tone)}
                          >
                            <s.Icon className="h-4 w-4" aria-hidden />
                            {s.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {r.ids.length > 0 ? r.ids.join(', ') : '—'}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{r.note}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroller>
          </Panel>
          {audit.webPixels.app + audit.webPixels.custom > 0 ? (
            <p className="text-xs text-muted-foreground">
              {audit.webPixels.app} app pixel{audit.webPixels.app === 1 ? '' : 's'} and{' '}
              {audit.webPixels.custom} custom pixel{audit.webPixels.custom === 1 ? '' : 's'} run
              through Shopify Customer Events. Connect your store to check their purchase events.
            </p>
          ) : null}
        </div>
      )}
    </DashboardSection>
  );
}
