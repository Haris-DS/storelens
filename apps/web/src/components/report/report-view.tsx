import { AlertTriangle, ListChecks, Lock } from 'lucide-react';
import { buildLenses, type CategoryScoreMap } from '@storelens/analytics';
import { Badge } from '@storelens/ui';
import type { CaptureInsights } from '@/lib/audience';
import type { ReportData } from '@/lib/report';
import { buildIssueItems, sortIssues, summarize } from '@/lib/report-model';
import { buildCroStrategy } from '@/lib/strategy';
import {
  AnalyticsIntelligence,
  CroIntelligence,
  DashboardSection,
  Panel,
  PerformanceIntelligence,
  ReportHero,
  SeoIntelligence,
} from './dashboard-sections';
import { DemographicsSection, MarketsSection } from './audience-markets';
import { MultiMarketSection } from './multi-market-section';
import { EmailGate } from './email-gate';
import { EntryPageSection } from './entry-page-section';
import { IssuesExplorer } from './issues-explorer';
import { JourneySection } from './journey-section';
import { PlanLocked } from './plan-locked';
import { UpgradeWall } from './upgrade-wall';
import { ReportAi } from '@/components/ai/report-ai';
import { playbookFor } from '@storelens/analytics/markets';
import { LeadForm } from './lead-form';
import { PixelAuditSection } from './pixel-audit-section';
import { GrowthPlanSection } from './growth-plan-section';
import { developerProfile } from '@/lib/developer';
import { buildGrowthPlan } from '@/lib/growth-plan';
import { ReportSidebar, type SidebarSection } from './report-sidebar';
import { ReportToolbar } from './report-toolbar';
import { RevenueSection } from './revenue-section';
import {
  LockedStrategy,
  MeasurementSection,
  RoadmapSection,
  TestsSection,
} from './strategy-sections';

interface Props {
  data: ReportData;
  /** Audience hypotheses + SEO/analytics signals from the stored captures (null if expired). */
  insights?: CaptureInsights | null;
  /** Render for print/PDF: everything expanded, no navigation, toolbar or gate. */
  print?: boolean;
  /** Live demo: hides account-only UI (lead form, toolbar) and labels the data as a sample. */
  demo?: boolean;
  /** AI analyst + report assistant (only when an AI provider is configured). */
  aiTarget?: { auditId: string } | { shareToken: string };
}

/**
 * The audit dashboard. Same component for owner reports, share links, the print/PDF layout and
 * the live demo — only the data and the viewer differ.
 */
export function ReportView({
  data,
  insights = null,
  print = false,
  demo = false,
  aiTarget,
}: Props) {
  const { audit, store, counts } = data;
  const canTrack = !print && !demo && (data.viewer === 'owner' || data.viewer === 'admin');
  const developer = developerProfile();
  const growthPlan = buildGrowthPlan({
    findings: data.findings,
    marketFocus: insights?.multiMarket?.focus ?? null,
  });
  const strategy = buildCroStrategy({
    findings: data.findings,
    overallScore: audit.overallScore,
    counts,
    isLimited: audit.isLimited,
    gated: data.gated,
  });
  const items = sortIssues(buildIssueItems(data.findings));
  const summary = summarize(items);
  // Free reports (anonymous teaser or free plan) show 3 lens scores; the rest are locked.
  const restricted = data.gated || data.limited;
  const lenses = buildLenses(
    data.categoryScores as unknown as CategoryScoreMap | null,
    insights?.signals ?? null,
  ).map((l) =>
    restricted && (l.key === 'analytics' || l.key === 'seo') ? { ...l, locked: true } : l,
  );
  const date = (audit.finishedAt ?? audit.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  // In the order the sections appear on the page.
  const sections: SidebarSection[] = restricted
    ? [
        { id: 'overview', label: 'Overview' },
        ...(data.entryPage ? [{ id: 'your-page' as const, label: 'Your page' }] : []),
        ...(data.journey.steps.length
          ? [{ id: 'journey' as const, label: 'Shopper journey' }]
          : []),
        { id: 'issues', label: 'Top issues', badge: summary.critical || undefined },
        { id: data.limited ? 'upgrade' : 'unlock', label: 'Full report' },
      ]
    : [
        { id: 'overview', label: 'Overview' },
        ...(data.entryPage ? [{ id: 'your-page' as const, label: 'Your page' }] : []),
        ...(data.journey.steps.length
          ? [{ id: 'journey' as const, label: 'Shopper journey' }]
          : []),
        { id: 'issues', label: 'Issues', badge: summary.critical || undefined },
        { id: 'cro', label: 'CRO' },
        { id: 'analytics', label: 'Analytics' },
        { id: 'pixels', label: 'Pixels' },
        { id: 'performance', label: 'Performance' },
        { id: 'seo', label: 'SEO' },
        { id: 'audience', label: 'Demographics' },
        { id: 'markets', label: 'Markets' },
        ...(canTrack && data.features.revenueEstimates
          ? [{ id: 'revenue' as const, label: 'Revenue estimate' }]
          : []),
        { id: 'roadmap', label: '14-day roadmap' },
        { id: 'tests', label: 'A/B tests' },
        { id: 'measurement', label: 'Measurement' },
        ...(growthPlan.phases.length ? [{ id: 'growth-plan' as const, label: 'Growth plan' }] : []),
      ];

  const meta = (
    <>
      <span>Audit · {date}</span>
      <Badge tone={store.platform === 'shopify' ? 'info' : 'neutral'}>
        {store.platform === 'shopify' ? 'Shopify' : store.platform}
      </Badge>
      {store.themeName ? <Badge tone="neutral">Theme: {store.themeName}</Badge> : null}
      {audit.targetMarket && playbookFor(audit.targetMarket) ? (
        <Badge tone="neutral">Market: {playbookFor(audit.targetMarket)?.name}</Badge>
      ) : null}
      {demo ? <Badge tone="warn">Sample data</Badge> : null}
    </>
  );

  const limits = (
    <details className="mt-4 max-w-2xl rounded-xl border border-dashed border-border px-3 py-2 text-sm print:hidden">
      <summary className="cursor-pointer text-muted-foreground">Limits of this audit</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        {strategy.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </details>
  );

  return (
    <div
      className={print ? 'space-y-10' : 'lg:grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-10'}
      data-report-ready="true"
    >
      {!print ? <ReportSidebar sections={sections} /> : null}

      <div className="min-w-0 space-y-12">
        <ReportHero
          domain={store.domain}
          meta={meta}
          score={audit.overallScore}
          strategy={strategy}
          lenses={lenses}
          summary={summary}
          print={print}
          compact={restricted}
          coverage={data.coverage}
          banner={
            <>
              {audit.isLimited ? (
                <div className="mt-4 flex max-w-2xl gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground"
                    aria-hidden
                  />
                  <p>
                    <span className="font-semibold">Limited audit.</span> Not a Shopify store, so
                    only platform-independent checks ran.
                  </p>
                </div>
              ) : null}
              {limits}
            </>
          }
          toolbar={!print && !demo ? <ReportToolbar data={data} /> : undefined}
        />

        {data.entryPage ? (
          <EntryPageSection
            page={data.entryPage}
            canTrack={canTrack}
            print={print}
            fixesHidden={data.fixesHidden}
          />
        ) : null}

        {aiTarget && !print && !demo ? <ReportAi target={aiTarget} /> : null}

        <JourneySection journey={data.journey} print={print} />

        <DashboardSection
          id="issues"
          icon={<ListChecks className="h-4 w-4" aria-hidden />}
          eyebrow="Sales opportunities"
          title={
            restricted
              ? `Your top ${data.findings.length} sales opportunities`
              : 'What is costing you sales, and what we will change'
          }
          subtitle="Each item shows what we saw on your store, why it costs sales, what we will change, the published benchmark for that change and how we will prove it with an A/B test. Speed and code health are under Technical health."
        >
          <IssuesExplorer
            items={items}
            canTrack={canTrack}
            print={print}
            defaultOpenFirst={!print}
            fixesHidden={data.fixesHidden}
          />
          {data.gated && !print ? (
            <div id="unlock" className="mt-6 scroll-mt-32 lg:scroll-mt-24 space-y-4">
              <EmailGate auditId={audit.id} hiddenCount={data.hiddenCount} />
              <LockedStrategy />
            </div>
          ) : null}
        </DashboardSection>

        {data.limited ? (
          <UpgradeWall hiddenCount={data.hiddenCount} isOwner={data.viewer === 'owner'} />
        ) : null}

        {!restricted ? (
          <>
            <CroIntelligence items={items} strategy={strategy} />
            <AnalyticsIntelligence signals={insights?.signals ?? null} />
            <PixelAuditSection audit={insights?.pixels ?? null} />
            <PerformanceIntelligence
              items={items}
              lens={lenses.find((l) => l.key === 'performance')}
            />
            <SeoIntelligence signals={insights?.signals ?? null} />
          </>
        ) : null}
        {restricted ? null : data.features.demographics ? (
          <DemographicsSection profile={insights?.audience ?? null} />
        ) : (
          <PlanLocked
            id="audience"
            feature="demographics"
            title="Who this store sells to — and how to convert them"
            description="Evidence-based audience hypotheses (geography, price positioning, gender focus, life stage, interests, motivations), each with a confidence level and concrete actions. Available on paid plans."
          />
        )}
        {restricted ? null : data.features.markets ? (
          insights?.multiMarket ? (
            <MultiMarketSection insights={insights.multiMarket} print={print} />
          ) : (
            <MarketsSection markets={insights?.markets ?? null} />
          )
        ) : (
          <PlanLocked
            id="markets"
            feature="markets"
            title="Converting shoppers by country"
            description="The payment methods shoppers in this store’s market expect (checked against what the store shows) and that country’s conversion practices. Available on paid plans."
          />
        )}

        {!restricted ? (
          <>
            {canTrack && data.features.revenueEstimates ? (
              <div id="revenue" className="scroll-mt-32 lg:scroll-mt-24">
                <RevenueSection data={data} print={print} canEdit={canTrack} />
              </div>
            ) : null}
            <RoadmapSection strategy={strategy} />
            <TestsSection strategy={strategy} />
            <MeasurementSection strategy={strategy} />
          </>
        ) : null}

        <GrowthPlanSection plan={growthPlan} developer={developer} print={print} />

        {!print ? (
          <Panel as="section" className="relative overflow-hidden p-6 sm:p-8">
            <div
              className="pointer-events-none absolute inset-0 bg-grid opacity-50 [mask-image:radial-gradient(60%_80%_at_0%_0%,black,transparent)]"
              aria-hidden
            />
            <div className="relative scroll-mt-32 lg:scroll-mt-24" id="get-help">
              <span className="eyebrow">Done for you</span>
              <h2 className="mt-3 text-2xl font-bold tracking-tight">
                {developer.name
                  ? `Hire ${developer.name} to fix these issues`
                  : 'Hire our Shopify CRO developer to fix these issues'}
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                This report shows what is costing you sales and why. Our Shopify developer and CRO
                specialist fixes it on your theme — properly, without app bloat — then measures the
                result in your store data so you can see the growth. Tell us about your store and
                we’ll reply within one business day with a plan and a quote.
              </p>
              <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
                {[
                  'Fixes prioritised by revenue impact',
                  'Built into your theme, no extra apps',
                  'Before / after results from your store',
                ].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                <LeadForm auditId={audit.id} />
              </div>
            </div>
          </Panel>
        ) : null}

        {data.gated && !print ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Lock className="h-3.5 w-3.5" aria-hidden /> The full report and progress checklist
            unlock with your email above.
          </p>
        ) : null}
      </div>
    </div>
  );
}
