import type { ReactNode } from 'react';
import {
  REPORT_DOCUMENT_TITLES,
  type CompanionDocument,
  type FindingView,
} from '@storelens/shared';
import type { CaptureInsights } from '@/lib/audience';
import {
  buildPrintModel,
  categoryName,
  notVerifiedReason,
  pageLabel,
  type PrintModel,
} from '@/lib/print-report';
import type { ReportData } from '@/lib/report-data';
import { buildReportPack, METHOD_LABEL, type ReportPack } from '@/lib/report-pack';
import { CoverContents, CoverFigures, PackCover } from './print-cover';
import { FindingEntry, NotVerifiedTable, packRefs, WorkingTable } from './print-finding';
import { OutcomeMark } from './print-charts';
import { Block, plural, RoadmapTable, RunningHeader, Section } from './print-report';

/**
 * The four companion documents of the report pack. Each is built from this audit's data only
 * (the same report model as the full report), carries the same F/R/X/E references, and says
 * what it could not include instead of filling the gap.
 */
export function CompanionReport({
  document,
  data,
  insights,
  logoSrc,
}: {
  document: CompanionDocument;
  data: ReportData;
  insights: CaptureInsights | null;
  logoSrc: string | null;
}) {
  const m = buildPrintModel(data, insights);
  const pack = buildReportPack(m);
  const Doc = DOCS[document];
  return (
    <div className="pr-doc" data-report-ready="true" data-report-document={document}>
      <RunningHeader title={REPORT_DOCUMENT_TITLES[document]} store={m.store.name} />
      <Doc m={m} pack={pack} logoSrc={logoSrc} />
    </div>
  );
}

type DocProps = { m: PrintModel; pack: ReportPack; logoSrc: string | null };

const DOCS: Record<CompanionDocument, (p: DocProps) => ReactNode> = {
  roadmap: RoadmapDoc,
  findings: FindingsDoc,
  experiments: ExperimentsDoc,
  technical: TechnicalDoc,
};

// ---------------------------------------------------------------------------------------------
// Shared parts

function Cover({
  m,
  logoSrc,
  document,
  figures,
  contents,
}: {
  m: PrintModel;
  logoSrc: string | null;
  document: CompanionDocument;
  figures: Array<{ value: ReactNode; label: string }>;
  contents: string[];
}) {
  return (
    <PackCover
      brand={m.data.brand}
      logoSrc={logoSrc}
      title={REPORT_DOCUMENT_TITLES[document]}
      domain={m.store.domain}
      reportDate={m.date}
      capturedDate={m.capturedDate}
      note={
        <>
          Companion to the {REPORT_DOCUMENT_TITLES.audit} for {m.store.name} of {m.date}. Finding
          (F), roadmap (R), experiment (X) and evidence (E) numbers are the same in every document
          of the pack. Built from StoreLens’s automated audit of the store’s public pages: no
          account access, no order placed, no analytics data.
        </>
      }
    >
      <CoverFigures items={figures} />
      <CoverContents items={contents} />
    </PackCover>
  );
}

function Ref({ children }: { children: ReactNode }) {
  return <span className="pr-ref">{children}</span>;
}

function Refs({ refs }: { refs: string[] }) {
  return refs.length > 0 ? (
    <>
      {refs.map((r) => (
        <Ref key={r}>{r}</Ref>
      ))}
    </>
  ) : (
    <span className="pr-muted">None</span>
  );
}

/** Free or gated report: the companions cover the findings the full report shows. */
function RestrictedNotice({ m }: { m: PrintModel }) {
  if (!m.restricted) return null;
  return (
    <p className="pr-notice">
      This is the free report: it covers the top {plural(m.data.findings.length, 'finding')}.
      {m.data.hiddenCount > 0
        ? ` ${plural(m.data.hiddenCount, 'more problem')} ${m.data.hiddenCount === 1 ? 'was' : 'were'} found and ${m.data.hiddenCount === 1 ? 'is' : 'are'} in the full report.`
        : ''}
    </p>
  );
}

/**
 * What a document could not include, stated rather than estimated. Common gaps come from the
 * audit's own records (coverage, measurements); `extra` adds the document's own.
 */
function SourcesAndGaps({ m, n, extra = [] }: { m: PrintModel; n: number; extra?: string[] }) {
  const coverage = m.data.coverage;
  const gaps = [
    'Manual review: no purchase-path probes, checkout steps or hand-tested discount codes are recorded for this audit, so nothing here was verified by a person.',
    ...(coverage.speed ? [coverage.speed.text] : []),
    ...(coverage.pageViews && coverage.pageViews.skipped > 0
      ? [`${coverage.pageViews.text}; skipped pages are not covered.`]
      : []),
    ...(m.data.metrics
      ? []
      : [
          'Business data: StoreLens has no traffic, conversion, revenue, acquisition-cost or margin data for this store, so no figure here is a forecast and no sales, CAC or margin analysis is included.',
        ]),
    'Third-party review data (review platforms, marketplaces) was not collected.',
    ...extra,
  ];
  return (
    <Section
      n={n}
      id="sources"
      title="Sources and gaps"
      lede="Every statement in this document comes from the automated audit recorded for this store on the date on the cover. What the audit did not record is listed here instead of being estimated."
    >
      <Block title="Built from">
        <ul className="pr-bullets">
          <li>
            The store’s public pages, loaded by the audit’s browser on mobile and desktop (
            {plural(m.data.journey.steps.length, 'page')} in the shopper journey).
          </li>
          <li>
            {plural(m.distribution.total, 'check result')}: {m.distribution.met} met,{' '}
            {m.distribution.partly} partly met, {m.distribution.notMet} not met and{' '}
            {m.distribution.notVerified} not verified.
          </li>
        </ul>
      </Block>
      <Block title="Not included">
        <ul className="pr-bullets pr-gap-list">
          {gaps.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </Block>
      <Block title="Limits of this audit">
        <ul className="pr-bullets">
          {m.strategy.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Block>
    </Section>
  );
}

function sectionNumbers(keys: string[]) {
  return (key: string) => keys.indexOf(key) + 1;
}

// ---------------------------------------------------------------------------------------------
// 30–60–90 Day Growth Roadmap

function RoadmapDoc({ m, pack, logoSrc }: DocProps) {
  const contents = [
    'Roadmap at a glance',
    'The roadmap in detail',
    'Measure before you change',
    'Sources and gaps',
  ];
  const num = sectionNumbers(['glance', 'detail', 'measure', 'sources']);
  return (
    <>
      <Cover
        m={m}
        logoSrc={logoSrc}
        document="roadmap"
        figures={[
          { value: pack.roadmap.length, label: 'roadmap items, each tied to a finding' },
          { value: 4, label: 'phases, from day 0 to day 90' },
          { value: pack.experiments.length, label: 'items validated with an A/B test' },
          { value: pack.fixes.length, label: 'fixes measured before and after' },
        ]}
        contents={contents}
      />
      <Section
        n={num('glance')}
        id="glance"
        title="Roadmap at a glance"
        lede="Every problem the audit found, placed in a phase by its priority. Each item names the finding that justifies it, the action, the KPI that shows whether it worked and how it is validated."
      >
        <RestrictedNotice m={m} />
        <table className="pr-table">
          <thead>
            <tr>
              <th style={{ width: '18%' }}>Phase</th>
              <th style={{ width: '30%' }}>Focus</th>
              <th style={{ width: '10%' }}>Items</th>
              <th>Roadmap items</th>
            </tr>
          </thead>
          <tbody>
            {pack.phases.map((p) => (
              <tr key={p.key}>
                <td className="pr-table-title">{p.days}</td>
                <td>{p.title}</td>
                <td className="pr-num">{p.items.length}</td>
                <td>
                  <Refs refs={p.items.map((r) => r.ref)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section
        n={num('detail')}
        id="detail"
        title="The roadmap in detail"
        lede="Phases follow each change’s priority (P0 to P3); timing depends on the team’s capacity. Findings are described in full in the Audit Findings, experiments in the Experimentation Backlog."
      >
        {pack.phases.map((p) => (
          <Block
            key={p.key}
            title={`${p.days}: ${p.title}`}
            meta={plural(p.items.length, 'item')}
            intro={p.intro}
            newPage={p.items.length > 6}
          >
            {p.items.length === 0 ? (
              <p className="pr-muted">Nothing at this priority in this audit.</p>
            ) : (
              <RoadmapTable items={p.items} />
            )}
          </Block>
        ))}
      </Section>
      <Section
        n={num('measure')}
        id="measure"
        title="Measure before you change"
        lede="Without a baseline no KPI above can show an effect. The audit’s measurement checks found:"
      >
        <MeasurementTable m={m} />
        <ul className="pr-bullets" style={{ marginTop: '4mm' }}>
          {m.strategy.measurement.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </Section>
      <SourcesAndGaps
        m={m}
        n={num('sources')}
        extra={[
          'Sales growth strategy, acquisition cost (CAC), upsell and contribution-margin sections need the store’s own business data and are left out.',
        ]}
      />
    </>
  );
}

const MEASUREMENT_STATUS: Record<string, string> = {
  yes: 'In place',
  partial: 'Partly in place',
  no: 'Not found',
  unknown: 'Not verified',
};

function MeasurementTable({ m }: { m: PrintModel }) {
  return (
    <table className="pr-table">
      <thead>
        <tr>
          <th style={{ width: '28%' }}>Measurement</th>
          <th style={{ width: '18%' }}>Status</th>
          <th>Detail</th>
        </tr>
      </thead>
      <tbody>
        {m.data.journey.measurement.map((s) => (
          <tr key={s.key}>
            <td className="pr-table-title">{s.label}</td>
            <td>{MEASUREMENT_STATUS[s.status] ?? s.status}</td>
            <td>{s.detail}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------------------------
// Audit Findings

function FindingsDoc({ m, pack, logoSrc }: DocProps) {
  const contents = [
    'Summary',
    'Findings',
    'What is working',
    'Not verified',
    'Evidence index',
    'Sources and gaps',
  ];
  const num = sectionNumbers([
    'summary',
    'findings',
    'working',
    'not-verified',
    'evidence',
    'sources',
  ]);
  const working = m.groups.find((g) => g.key === 'working')?.items ?? [];
  const problemGroups = m.groups.filter((g) => g.key !== 'working');
  return (
    <>
      <Cover
        m={m}
        logoSrc={logoSrc}
        document="findings"
        figures={[
          { value: pack.findings.length, label: 'findings, each with its evidence' },
          { value: m.summary.critical + m.summary.high, label: 'rated critical or high' },
          { value: working.length, label: 'checks the store passed' },
          { value: m.notVerified.length, label: 'checks that could not be verified' },
        ]}
        contents={contents}
      />
      <Section n={num('summary')} id="summary" title="Summary" lede={m.strategy.headline}>
        <RestrictedNotice m={m} />
        <table className="pr-table">
          <tbody>
            {(['critical', 'high', 'medium', 'low'] as const).map((sev) => (
              <tr key={sev}>
                <td className="pr-table-title" style={{ width: '36%' }}>
                  {sev[0]?.toUpperCase()}
                  {sev.slice(1)} priority
                </td>
                <td className="pr-num">{plural(m.summary[sev], 'finding')}</td>
                <td>
                  <Refs
                    refs={pack.findings.filter((f) => f.item.severity === sev).map((f) => f.ref)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section
        n={num('findings')}
        id="findings"
        title="Findings"
        lede="Numbered in priority order. Each finding shows what was captured, why it matters, the recommended change and its references: the captured pages (E), its roadmap item (R) and its experiment (X)."
      >
        {problemGroups.map((g) => (
          <Block
            key={g.key}
            title={g.title}
            meta={plural(g.items.length, 'finding')}
            intro={g.intro}
            newPage={g.items.length > 0}
          >
            {g.items.length === 0 ? (
              <p className="pr-muted">None in this audit.</p>
            ) : (
              g.items.map((i) => (
                <FindingEntry key={i.finding.id} item={i} refs={packRefs(pack, i.finding.id)} />
              ))
            )}
          </Block>
        ))}
      </Section>
      <Section
        n={num('working')}
        id="working"
        title="What is working"
        lede="Checks the store passed. They are worth protecting when the theme, apps or page layouts change."
      >
        {working.length === 0 ? (
          <p className="pr-muted">No check passed among the findings in this report.</p>
        ) : (
          <WorkingTable items={working} />
        )}
      </Section>
      <Section
        n={num('not-verified')}
        id="not-verified"
        title="Not verified"
        lede="Checks the audit could not verify. They are left out of every score rather than guessed, and need a person to confirm them."
      >
        {m.notVerified.length === 0 ? (
          <p className="pr-muted">Every check in this report could be verified.</p>
        ) : (
          <NotVerifiedTable findings={m.notVerified} />
        )}
      </Section>
      <Section
        n={num('evidence')}
        id="evidence"
        title="Evidence index"
        lede="The pages the audit captured, numbered as they are cited by every finding. Site-wide findings cite no single page."
      >
        <EvidenceTable pack={pack} />
      </Section>
      <SourcesAndGaps m={m} n={num('sources')} />
    </>
  );
}

function EvidenceTable({ pack, detail = false }: { pack: ReportPack; detail?: boolean }) {
  if (pack.evidence.length === 0)
    return <p className="pr-muted">No page captures are stored for this audit.</p>;
  return (
    <table className="pr-table">
      <thead>
        <tr>
          <th style={{ width: '7%' }}>Ref</th>
          <th style={{ width: '20%' }}>Page</th>
          <th style={{ width: '10%' }}>Device</th>
          <th>Address</th>
          {detail ? (
            <>
              <th className="pr-right" style={{ width: '11%' }}>
                Load time
              </th>
              <th className="pr-right" style={{ width: '9%' }}>
                Pop-ups
              </th>
            </>
          ) : (
            <th style={{ width: '24%' }}>Findings</th>
          )}
        </tr>
      </thead>
      <tbody>
        {pack.evidence.map((e) => (
          <tr key={e.ref}>
            <td>
              <Ref>{e.ref}</Ref>
            </td>
            <td className="pr-table-title">{pageLabel(e.step.key)}</td>
            <td>{e.step.device === 'mobile' ? 'Mobile' : 'Desktop'}</td>
            <td className="pr-url">{e.step.url}</td>
            {detail ? (
              <>
                <td className="pr-right pr-num">
                  {e.step.loadTimeMs == null
                    ? 'Not measured'
                    : `${(e.step.loadTimeMs / 1000).toFixed(1)} s`}
                </td>
                <td className="pr-right pr-num">{e.step.popups.length}</td>
              </>
            ) : (
              <td>
                <Refs refs={e.findings} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------------------------
// Experimentation Backlog

function ExperimentsDoc({ m, pack, logoSrc }: DocProps) {
  const contents = [
    'How the experiments were chosen',
    'Backlog summary',
    'Experiments',
    'Fixes that are not experiments',
    'Sources and gaps',
  ];
  const num = sectionNumbers(['method', 'summary', 'experiments', 'fixes', 'sources']);
  const findingOf = (fRef: string) => pack.findings.find((f) => f.ref === fRef);
  return (
    <>
      <Cover
        m={m}
        logoSrc={logoSrc}
        document="experiments"
        figures={[
          { value: pack.experiments.length, label: 'experiments, each tied to a finding' },
          {
            value: pack.experiments.filter((x) => x.level === 'P0' || x.level === 'P1').length,
            label: 'at priority P0 or P1',
          },
          { value: pack.fixes.length, label: 'fixes measured before and after instead' },
          {
            value: new Set(pack.experiments.map((x) => x.primaryMetric)).size,
            label: 'primary metrics, each with its guardrails',
          },
        ]}
        contents={contents}
      />
      <Section
        n={num('method')}
        id="method"
        title="How the experiments were chosen"
        lede="Every roadmap item in an area a split test can measure becomes an experiment: product page, cart and checkout, trust, order value, navigation and mobile. Speed and measurement fixes are measured before and after instead."
      >
        <RestrictedNotice m={m} />
        <ul className="pr-bullets">
          <li>
            Each hypothesis comes from the finding’s recommended change and why it matters; the
            primary metric and the first guardrail come from the finding’s area.
          </li>
          <li>
            Every experiment also keeps revenue per visitor as a guardrail, so a gain in one metric
            cannot hide a loss in sales.
          </li>
          <li>
            Sample size and run time are not calculated: StoreLens has no traffic or conversion data
            for this store. Calculate them from the store’s own baseline before launching.
          </li>
        </ul>
      </Section>
      <Section n={num('summary')} id="summary" title="Backlog summary">
        {pack.experiments.length === 0 ? (
          <p className="pr-muted">
            None of this audit’s problems is in an area an A/B test measures; every fix is measured
            before and after (below).
          </p>
        ) : (
          <table className="pr-table">
            <thead>
              <tr>
                <th style={{ width: '7%' }}>Ref</th>
                <th style={{ width: '37%' }}>Experiment</th>
                <th style={{ width: '26%' }}>Primary metric</th>
                <th style={{ width: '9%' }}>Priority</th>
                <th>Finding, roadmap</th>
              </tr>
            </thead>
            <tbody>
              {pack.experiments.map((x) => (
                <tr key={x.ref}>
                  <td>
                    <Ref>{x.ref}</Ref>
                  </td>
                  <td className="pr-table-title">{x.title}</td>
                  <td>{x.primaryMetric}</td>
                  <td className="pr-num">{x.level}</td>
                  <td>
                    <Ref>{x.findingRef}</Ref>
                    <Ref>{x.roadmapRef}</Ref>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      {pack.experiments.length > 0 ? (
        <Section n={num('experiments')} id="experiments" title="Experiments">
          {pack.experiments.map((x) => {
            const f = findingOf(x.findingRef);
            return (
              <article className="pr-xp" key={x.ref} data-experiment={x.ref}>
                <div className="pr-xp-head">
                  <Ref>{x.ref}</Ref>
                  <h4>{x.title}</h4>
                </div>
                <dl className="pr-xp-grid">
                  <dt>Hypothesis</dt>
                  <dd>{x.hypothesis}</dd>
                  <dt>Control</dt>
                  <dd>{f?.item.finding.summary ?? 'The store as captured by the audit.'}</dd>
                  <dt>Variation</dt>
                  <dd>{f?.item.finding.fixGuide.what}</dd>
                  <dt>Primary metric</dt>
                  <dd>{x.primaryMetric}</dd>
                  <dt>Guardrails</dt>
                  <dd>{x.guardrails.join('; ')}</dd>
                  <dt>Sample size</dt>
                  <dd>Not calculated: no traffic or conversion data. Size it from the baseline.</dd>
                  <dt>Decision rule</dt>
                  <dd>{x.decisionRule}</dd>
                  <dt>References</dt>
                  <dd className="pr-refs" style={{ marginTop: 0 }}>
                    <span>
                      Finding <Ref>{x.findingRef}</Ref>
                    </span>
                    <span>
                      Roadmap <Ref>{x.roadmapRef}</Ref>
                    </span>
                    <span>
                      Evidence{' '}
                      {f && f.evidence.length > 0 ? <Refs refs={f.evidence} /> : 'site-wide'}
                    </span>
                  </dd>
                </dl>
              </article>
            );
          })}
        </Section>
      ) : null}
      <Section
        n={num('fixes')}
        id="fixes"
        title="Fixes that are not experiments"
        lede="Changes a split test does not measure well (speed, tracking), that fix a broken element or that every shopper needs at once: make the change, then compare the KPI over equal periods before and after."
      >
        {pack.fixes.length === 0 ? (
          <p className="pr-muted">Every roadmap item has an experiment.</p>
        ) : (
          <RoadmapTable items={pack.fixes} />
        )}
      </Section>
      <SourcesAndGaps
        m={m}
        n={num('sources')}
        extra={['Required traffic and test duration: not calculated without the store’s baseline.']}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Technical Results

function TechnicalDoc({ m, pack, logoSrc }: DocProps) {
  const contents = [
    'Audit record',
    'Scores by area',
    'Engine results',
    'Manual verification',
    'Page captures',
    'Measurement set-up',
    'Sources and gaps',
  ];
  const num = sectionNumbers([
    'record',
    'scores',
    'engine',
    'manual',
    'captures',
    'measurement',
    'sources',
  ]);
  const coverage = m.data.coverage;
  const automated = pack.checks.filter((c) => c.finding.status !== 'not_detectable');
  return (
    <>
      <Cover
        m={m}
        logoSrc={logoSrc}
        document="technical"
        figures={[
          { value: m.distribution.total, label: 'check results recorded by the engine' },
          { value: m.distribution.verified, label: 'verified automatically' },
          { value: m.distribution.notVerified, label: 'need manual verification' },
          { value: pack.evidence.length, label: 'pages in the shopper journey' },
        ]}
        contents={contents}
      />
      <Section n={num('record')} id="record" title="Audit record">
        <table className="pr-table">
          <tbody>
            <Row label="Store">
              {m.store.name}
              {m.data.brand.source === 'domain' ? (
                <span className="pr-muted"> (no name declared in the store’s metadata)</span>
              ) : null}
            </Row>
            <Row label="Address">{m.store.url}</Row>
            <Row label="Platform">
              {m.store.platform}
              {m.store.theme ? `, theme ${m.store.theme}` : ''}
            </Row>
            <Row label="Report date">{m.date}</Row>
            <Row label="Evidence captured">{m.capturedDate ?? 'Not recorded'}</Row>
            <Row label="Overall score">
              {m.score.overall === null ? 'Not scored' : `${m.score.overall} of 100`}
            </Row>
            <Row label="Page views">
              {coverage.pageViews?.text ?? 'Not recorded for this audit'}
            </Row>
            <Row label="PageSpeed">{coverage.speed?.text ?? 'PageSpeed data was recorded.'}</Row>
            <Row label="Check results">
              {m.distribution.met} met, {m.distribution.partly} partly met, {m.distribution.notMet}{' '}
              not met, {m.distribution.notVerified} not verified ({m.distribution.total} in all)
            </Row>
          </tbody>
        </table>
      </Section>
      <Section
        n={num('scores')}
        id="scores"
        title="Scores by area"
        lede="Scores come from verified checks only; an area with too few verified checks is not scored."
      >
        <table className="pr-table">
          <thead>
            <tr>
              <th style={{ width: '30%' }}>Area</th>
              <th className="pr-right" style={{ width: '12%' }}>
                Score
              </th>
              <th className="pr-right">Met</th>
              <th className="pr-right">Partly</th>
              <th className="pr-right">Not met</th>
              <th className="pr-right">Not verified</th>
              <th className="pr-right">Weight</th>
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r) => (
              <tr key={r.key}>
                <td className="pr-table-title">{r.label}</td>
                <td className="pr-right pr-num">{r.score ?? 'Not scored'}</td>
                <td className="pr-right pr-num">{r.passed}</td>
                <td className="pr-right pr-num">{r.warning}</td>
                <td className="pr-right pr-num">{r.failed}</td>
                <td className="pr-right pr-num">{r.notVerified}</td>
                <td className="pr-right pr-num">
                  {r.weighted ? `${Math.round(r.weightShare * 100)}%` : 'Reported only'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section
        n={num('engine')}
        id="engine"
        title="Engine results"
        lede="Every check result the audit engine verified on the captured pages, with how it was decided. These are automated results: none was confirmed by hand."
      >
        <CheckTable checks={automated} />
      </Section>
      <Section
        n={num('manual')}
        id="manual"
        title="Manual verification"
        lede="No manual verification is recorded for this audit. The checks below could not be decided automatically; a person has to confirm each one, and until then it counts toward no score."
      >
        {m.notVerified.length === 0 ? (
          <p className="pr-muted">Every check could be decided automatically.</p>
        ) : (
          <table className="pr-table">
            <thead>
              <tr>
                <th style={{ width: '34%' }}>Check</th>
                <th style={{ width: '16%' }}>Area</th>
                <th>Why it was not verified</th>
              </tr>
            </thead>
            <tbody>
              {m.notVerified.map((f) => (
                <tr key={f.id}>
                  <td className="pr-table-title">{f.personalizedTitle ?? f.title}</td>
                  <td>{categoryName(f.category)}</td>
                  <td>{notVerifiedReason(f)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section
        n={num('captures')}
        id="captures"
        title="Page captures"
        lede="Loaded by the audit’s browser like a first-time visitor. Load time is how long that browser took: a crawler measurement, not a Core Web Vital."
      >
        <EvidenceTable pack={pack} detail />
      </Section>
      <Section n={num('measurement')} id="measurement" title="Measurement set-up">
        <MeasurementTable m={m} />
      </Section>
      <SourcesAndGaps m={m} n={num('sources')} />
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr>
      <td className="pr-table-title" style={{ width: '28%' }}>
        {label}
      </td>
      <td>{children}</td>
    </tr>
  );
}

function CheckTable({ checks }: { checks: ReportPack['checks'] }) {
  return (
    <table className="pr-table">
      <thead>
        <tr>
          <th style={{ width: '15%' }}>Area</th>
          <th>Check</th>
          <th style={{ width: '16%' }}>Result</th>
          <th style={{ width: '17%' }}>Method</th>
          <th style={{ width: '8%' }}>Ref</th>
        </tr>
      </thead>
      <tbody>
        {checks.map(({ finding: f, method, ref }) => (
          <tr key={f.id}>
            <td>{categoryName(f.category)}</td>
            <td className="pr-table-title">{checkLabel(f)}</td>
            <td>
              <OutcomeMark status={f.status} />
            </td>
            <td>{method ? METHOD_LABEL[method] : 'Not recorded'}</td>
            <td>{ref ? <Ref>{ref}</Ref> : null}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function checkLabel(f: FindingView): string {
  const where = f.device ? `${pageLabel(f.pageType)}, ${f.device}` : pageLabel(f.pageType);
  return `${f.personalizedTitle ?? f.title} (${where})`;
}
