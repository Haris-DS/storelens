import { FileText } from 'lucide-react';
import { ScoreRing } from '@storelens/ui';
import type { EntryPageReport } from '@/lib/report-data';
import { buildIssueItems, issueAnchor, sortIssues } from '@/lib/report-model';
import { DashboardSection } from './dashboard-sections';
import { IssuesExplorer } from './issues-explorer';

const KIND_LABEL: Record<EntryPageReport['kind'], string> = {
  landing: 'page',
  product: 'product page',
  collection: 'collection page',
};

/**
 * "Your page": the exact page the merchant pasted, reported before the store-wide report.
 * Landing pages (blog posts, /pages/…) get their own issue cards; for product and collection
 * pages the same issues already appear in the store list, so this section links to them.
 */
export function EntryPageSection({
  page,
  canTrack,
  print,
  fixesHidden,
}: {
  page: EntryPageReport;
  canTrack: boolean;
  print: boolean;
  fixesHidden: boolean;
}) {
  const path = (() => {
    try {
      const u = new URL(page.url);
      return decodeURI(u.pathname);
    } catch {
      return page.url;
    }
  })();
  const actionable = page.findings.filter((f) => f.status === 'fail' || f.status === 'warning');
  const items = sortIssues(buildIssueItems(page.findings));
  const kind = KIND_LABEL[page.kind];

  return (
    <DashboardSection
      id="your-page"
      icon={<FileText className="h-4 w-4" aria-hidden />}
      eyebrow="Your page"
      title={`Report for the ${kind} you entered`}
      subtitle="We audited this page first. The full store report follows below."
    >
      <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center">
        <ScoreRing score={page.score} size={112} strokeWidth={10} label="Page score" />
        <div className="min-w-0 space-y-2">
          <a
            href={page.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate font-mono text-sm text-primary hover:underline"
          >
            {path}
          </a>
          <p className="text-sm text-muted-foreground">
            {page.counts.fail} failed · {page.counts.warning} to improve · {page.counts.pass} passed
            {page.counts.notDetectable > 0
              ? ` · ${page.counts.notDetectable} could not be verified`
              : ''}
          </p>
          {page.score === null ? (
            <p className="text-sm text-muted-foreground">
              Not enough of this page could be checked to give it a fair score.
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-5">
        {page.sharedWithStore ? (
          actionable.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No issues found on this {kind}.
            </p>
          ) : (
            <ul className="space-y-2">
              {actionable.map((f) => (
                <li key={f.id}>
                  <a
                    href={`#${issueAnchor(f.checkId)}`}
                    className="flex items-start justify-between gap-3 rounded-xl border border-border p-3 text-sm hover:bg-muted"
                  >
                    <span className="font-medium">{f.personalizedTitle ?? f.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {f.status === 'fail' ? 'Fix' : 'Improve'} →
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )
        ) : (
          <IssuesExplorer
            items={items}
            canTrack={canTrack}
            print={print}
            defaultOpenFirst={!print}
            fixesHidden={fixesHidden}
          />
        )}
      </div>
    </DashboardSection>
  );
}
