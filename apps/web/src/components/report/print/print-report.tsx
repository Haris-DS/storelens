import type { ReactNode } from 'react';
import { scoreVerdict } from '@storelens/analytics';
import {
  CATEGORY_WEIGHTS,
  CHECK_CATEGORIES,
  INFERRED_WEIGHT,
  MIN_CATEGORY_COVERAGE,
  WARNING_PASS_CREDIT,
} from '@storelens/shared';
import {
  COMPANION_DOCUMENTS,
  REPORT_DOCUMENT_PURPOSE,
  REPORT_DOCUMENT_TITLES,
} from '@storelens/shared';
import type { CaptureInsights } from '@/lib/audience';
import {
  BASIS_EXPLANATION,
  BASIS_LABEL,
  buildPrintModel,
  categoryName,
  cssString,
  evidenceBasis,
  OUTCOME_LABEL,
  REPORT_TITLE,
  SEVERITY_LABEL,
  type PrintModel,
} from '@/lib/print-report';
import type { ReportData } from '@/lib/report-data';
import { buildReportPack, type ReportPack } from '@/lib/report-pack';
import { buildIssueItems, sortIssues, type IssueItem } from '@/lib/report-model';
import {
  CoverageChart,
  DistributionChart,
  Ledger,
  OutcomeMark,
  OutcomeStrip,
  ScoreBar,
  SeverityChart,
} from './print-charts';
import { PackCover } from './print-cover';
import { FindingEntry, NotVerifiedTable, packRefs, WorkingTable } from './print-finding';

/**
 * The printed / PDF report. Presentation only: it reads the same report data as the web report
 * and lays it out for A4. It does not score, rank or re-word findings (see lib/print-report.ts).
 */
export function PrintReport({
  data,
  insights,
  shareUrl,
  logoSrc,
}: {
  data: ReportData;
  insights: CaptureInsights | null;
  /** Online version of the report (the share link), when the viewer may see it. */
  shareUrl: string | null;
  /** The store's stored logo as a data URI, or null for a name-only cover. */
  logoSrc: string | null;
}) {
  const m = buildPrintModel(data, insights);
  const pack = buildReportPack(m);
  const showHypotheses =
    !m.restricted && insights !== null && (data.features.demographics || data.features.markets);
  const sections = [
    'summary',
    'scores',
    'findings',
    'evidence',
    ...(showHypotheses ? ['hypotheses'] : []),
    ...(m.restricted ? [] : ['roadmap']),
    'about',
  ];
  const num = (key: string) => sections.indexOf(key) + 1;

  return (
    <div className="pr-doc" data-report-ready="true" data-report-document="audit">
      <RunningHeader title={REPORT_DOCUMENT_TITLES.audit} store={m.store.name} />
      <Cover m={m} logoSrc={logoSrc} />
      <Summary m={m} n={num('summary')} />
      <Scores m={m} n={num('scores')} />
      <Findings m={m} n={num('findings')} pack={pack} />
      <EvidenceSection m={m} n={num('evidence')} pack={pack} />
      {showHypotheses ? <Hypotheses m={m} n={num('hypotheses')} /> : null}
      {m.restricted ? null : <Roadmap n={num('roadmap')} pack={pack} />}
      <About m={m} n={num('about')} shareUrl={shareUrl} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Building blocks

/** Running header on every page after the cover: the document title left, the store right. */
export function RunningHeader({ title, store }: { title: string; store: string }) {
  const box = `font-family: var(--font-inter), 'Helvetica Neue', Arial, sans-serif; font-size: 7.5pt; color: #767c86; vertical-align: bottom; padding-bottom: 6mm;`;
  return (
    <style>{`@page { @top-left { content: ${cssString(title)}; ${box} } @top-right { content: ${cssString(store)}; ${box} } } @page :first { @top-left { content: none; } @top-right { content: none; } }`}</style>
  );
}

export function Section({
  n,
  title,
  lede,
  children,
  id,
}: {
  n: number;
  title: string;
  lede?: ReactNode;
  children: ReactNode;
  id: string;
}) {
  return (
    <section className="pr-section" id={id} aria-labelledby={`${id}-title`}>
      <header className="pr-section-head">
        <span className="pr-section-num">{n}</span>
        <h2 className="pr-section-title" id={`${id}-title`}>
          {title}
        </h2>
      </header>
      {lede ? <p className="pr-lede">{lede}</p> : null}
      {children}
    </section>
  );
}

export function Block({
  title,
  meta,
  intro,
  children,
  newPage = false,
}: {
  title: string;
  meta?: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  /** Start on a new page (finding groups), so a heading is never stranded at a page foot. */
  newPage?: boolean;
}) {
  return (
    <div className={newPage ? 'pr-block pr-block--page' : 'pr-block'}>
      <div className="pr-keep">
        <div className="pr-block-head">
          <h3>{title}</h3>
          {meta !== undefined ? <span className="pr-block-meta">{meta}</span> : null}
        </div>
        {intro ? <p className="pr-block-intro">{intro}</p> : null}
      </div>
      <div className="pr-block-body">{children}</div>
    </div>
  );
}

const percent = (x: number) => `${Math.round(x * 100)}%`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function coverageSentence(m: PrintModel): string {
  const d = m.distribution;
  const parts = [
    `${d.verified} of ${plural(d.total, 'check')} could be verified on the store’s public pages.`,
  ];
  if (d.notVerified > 0)
    parts.push(
      `${d.notVerified} could not be verified and ${d.notVerified === 1 ? 'is' : 'are'} left out of every score.`,
    );
  if (m.score.overall !== null && m.coverage.excluded.length > 0)
    parts.push(
      `${m.coverage.excluded.join(', ')} could not be scored, so the overall score rests on ${percent(m.coverage.weightCovered)} of its usual weighting.`,
    );
  return parts.join(' ');
}

/** What the audit recorded about its page views and PageSpeed data (shared report data). */
function recordedCoverage(m: PrintModel): string {
  const { pageViews, speed } = m.data.coverage;
  return [pageViews ? `${pageViews.text}.` : null, speed?.text].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------------------------
// Cover

function Cover({ m, logoSrc }: { m: PrintModel; logoSrc: string | null }) {
  const scores = Object.fromEntries(m.rows.map((r) => [r.key, r.score]));
  return (
    <PackCover
      brand={m.data.brand}
      logoSrc={logoSrc}
      title={REPORT_TITLE}
      domain={m.store.domain}
      reportDate={m.date}
      capturedDate={m.capturedDate}
      note="Prepared by StoreLens from the store’s public pages. Findings marked “Likely” and all audience and market statements are interpretations to verify, not measured facts."
    >
      {m.store.url !== `https://${m.store.domain}` &&
      m.store.url !== `https://www.${m.store.domain}` ? (
        <p className="pr-cover-address">Audited page: {m.store.url}</p>
      ) : null}
      <dl className="pr-cover-facts">
        <div>
          <dt>Platform</dt>
          <dd>
            {m.store.platform}
            {m.store.theme ? (
              <span className="pr-muted pr-small">, theme {m.store.theme}</span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>Market</dt>
          <dd>
            {m.market ? (
              <>
                {m.market.name}
                {m.market.how === 'inferred' ? (
                  <span className="pr-muted pr-small"> (inferred)</span>
                ) : null}
              </>
            ) : (
              'Not specified'
            )}
          </dd>
        </div>
      </dl>

      <div className="pr-cover-score">
        <div>
          <div className="pr-score-figure">
            {m.score.overall === null ? (
              <strong className="pr-score-none">Not scored</strong>
            ) : (
              <>
                <strong>{m.score.overall}</strong>
                <span>/100</span>
              </>
            )}
          </div>
          <div className="pr-score-band">
            {m.score.overall === null
              ? 'Too few checks could be verified for an overall score'
              : `Overall score, ${m.score.band.toLowerCase()}`}
          </div>
        </div>
        <div>
          <p className="pr-cover-statement">{m.strategy.headline}</p>
          <p className="pr-cover-coverage">{coverageSentence(m)}</p>
        </div>
      </div>

      <div className="pr-cover-ledger">
        <p className="pr-small pr-muted" style={{ marginBottom: '3mm' }}>
          Each square is one check, grouped by area. Scores on the right.
        </p>
        <Ledger rows={m.ledger} scores={scores} />
      </div>
    </PackCover>
  );
}

// ---------------------------------------------------------------------------------------------
// 1 Executive summary

function Summary({ m, n }: { m: PrintModel; n: number }) {
  const d = m.distribution;
  const s = m.summary;
  const p = m.problems;
  const outcomes = `Of the ${plural(d.verified, 'verified check')}, ${d.met} ${d.met === 1 ? 'is' : 'are'} met, ${d.partly} partly met and ${d.notMet} not met.`;
  const ratings =
    p.hidden > 0
      ? `This free report shows the ${p.shown} most urgent of the ${plural(p.total, 'problem')}: ${s.critical} critical and ${s.high} high.`
      : `${plural(s.critical, 'problem')} ${s.critical === 1 ? 'is' : 'are'} rated critical and ${s.high} high.`;
  const position =
    d.verified > 0
      ? `${outcomes} ${ratings}`
      : 'No check could be verified on the captured pages, so this audit cannot describe the store’s position.';
  return (
    <Section n={n} id="summary" title="Executive summary" lede={position}>
      <dl className="pr-figures">
        <div className="pr-figure">
          <dt>Overall score</dt>
          <dd>
            {m.score.overall === null ? (
              <span className="pr-figure-none">Not scored</span>
            ) : (
              <>
                {m.score.overall}
                <small>/100</small>
              </>
            )}
            <span className="pr-figure-note">
              {m.score.overall === null ? 'Too few checks verified' : m.score.band}
            </span>
          </dd>
        </div>
        <div className="pr-figure">
          <dt>Problems found</dt>
          <dd>
            {p.total}
            <span className="pr-figure-note">
              {p.hidden > 0
                ? `${p.shown} shown in this report`
                : `${s.critical} critical, ${s.high} high, ${s.medium} medium, ${s.low} low`}
            </span>
          </dd>
        </div>
        <div className="pr-figure">
          <dt>Checks verified</dt>
          <dd>
            {d.verified}
            <small>of {d.total}</small>
            <span className="pr-figure-note">{d.notVerified} not verified</span>
          </dd>
        </div>
        <div className="pr-figure">
          <dt>Checks met</dt>
          <dd>
            {d.met}
            <span className="pr-figure-note">{d.partly} partly met</span>
          </dd>
        </div>
      </dl>

      <Block
        title="Top problems needing attention"
        meta={plural(m.topProblems.length, 'item')}
        intro="Ranked by priority, then by impact against effort. Each line says how the problem is known."
      >
        {m.topProblems.length === 0 ? (
          <p className="pr-muted">No problems were found on the checks that could be verified.</p>
        ) : (
          <ProblemList items={m.topProblems} />
        )}
      </Block>

      <div className="pr-two">
        <Block title="What is working" intro="High-impact checks the store passed.">
          {m.restricted && d.met > 0 ? (
            <p className="pr-muted">{metInFullReport(d.met)}</p>
          ) : m.strategy.strengths.length === 0 ? (
            <p className="pr-muted">No high-impact check was met.</p>
          ) : (
            <ul className="pr-bullets">
              {m.strategy.strengths.map((f) => (
                <li key={f.id}>{f.personalizedTitle ?? f.title}</li>
              ))}
            </ul>
          )}
        </Block>
        <Block
          title="Management priorities"
          intro={
            m.restricted
              ? 'Areas of the critical and high-priority problems shown in this report.'
              : 'Areas holding the most critical and high-priority problems.'
          }
        >
          {m.areas.length === 0 ? (
            <p className="pr-muted">No area has a critical or high-priority problem.</p>
          ) : (
            <ul className="pr-bullets">
              {m.areas.map((a) => (
                <li key={a.key}>
                  <span className="pr-table-title">{a.label}</span>:{' '}
                  {[a.critical ? `${a.critical} critical` : null, a.high ? `${a.high} high` : null]
                    .filter(Boolean)
                    .join(', ')}
                  {a.score !== null ? (
                    <span className="pr-muted">; area score {a.score}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Block>
      </div>
    </Section>
  );
}

/** One line per problem: priority chip, title, area, outcome and how it is known. */
function ProblemList({ items }: { items: IssueItem[] }) {
  return (
    <ol className="pr-list">
      {items.map((i) => (
        <li key={i.finding.id}>
          <span>
            {i.severity ? (
              <span className={`pr-sev pr-sev--${i.severity}`}>{SEVERITY_LABEL[i.severity]}</span>
            ) : null}
          </span>
          <div>
            <div className="pr-list-title">{i.finding.personalizedTitle ?? i.finding.title}</div>
            <div className="pr-list-meta">
              {categoryName(i.finding.category)}, {OUTCOME_LABEL[i.finding.status].toLowerCase()},{' '}
              {BASIS_LABEL[evidenceBasis(i.finding)].toLowerCase()}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function metInFullReport(met: number): string {
  return `${plural(met, 'check')} ${met === 1 ? 'was' : 'were'} met. The full report lists them.`;
}

// ---------------------------------------------------------------------------------------------
// 2 Scores and coverage

function Scores({ m, n }: { m: PrintModel; n: number }) {
  const lede = `The overall score is the weighted average of the area scores below. An area is scored only when at least ${percent(MIN_CATEGORY_COVERAGE)} of its checks, and at least two, could be verified. Checks that could not be verified are left out rather than counted as failures. A partly met check earns ${percent(WARNING_PASS_CREDIT)} credit, and a problem that could only be inferred counts at ${percent(INFERRED_WEIGHT)} weight.`;
  return (
    <Section n={n} id="scores" title="Scores and coverage" lede={lede}>
      <Block
        title="Overall score"
        meta={m.score.overall === null ? 'Not scored' : `${m.score.overall}/100`}
      >
        <p className="pr-prose" style={{ marginLeft: 'calc(var(--pr-rail) + var(--pr-gap))' }}>
          {m.score.overall === null
            ? 'Too few areas could be scored to give an overall score.'
            : `${m.score.overall} out of 100, ${m.score.band.toLowerCase()}.`}{' '}
          {coverageSentence(m)}
          {recordedCoverage(m) ? ` ${recordedCoverage(m)}` : null}
        </p>
      </Block>

      <Block
        title="Scores by area"
        intro="Weight is each area’s share of the overall score. Measurement is reported here but never counts toward the overall score."
      >
        <table className="pr-table">
          <thead>
            <tr>
              <th style={{ width: '24%' }}>Area</th>
              <th style={{ width: '11%' }}>Weight</th>
              <th style={{ width: '28%' }}>Score</th>
              <th>Outcomes</th>
              <th className="pr-right" style={{ width: '12%' }}>
                Verified
              </th>
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r) => (
              <tr key={r.key}>
                <td className="pr-table-title">{r.label}</td>
                <td className="pr-num">{r.weighted ? percent(r.weightShare) : 'Not in score'}</td>
                <td>
                  <ScoreBar score={r.score} />
                  {r.score === null && r.total > 0 ? (
                    <div className="pr-muted" style={{ fontSize: '10px', marginTop: '0.8mm' }}>
                      Not scored: too few checks verified
                    </div>
                  ) : null}
                </td>
                <td>
                  <OutcomeStrip row={r} />
                  {r.total > 0 ? (
                    <div
                      className="pr-muted pr-num"
                      style={{ fontSize: '10px', marginTop: '0.8mm' }}
                    >
                      {r.failed} not met, {r.warning} partly, {r.passed} met, {r.notVerified} not
                      verified
                    </div>
                  ) : null}
                </td>
                <td className="pr-right pr-num">
                  {r.total === 0 ? '—' : `${r.total - r.notVerified}/${r.total}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>

      <Block
        title="Readings by discipline"
        intro="CRO, UX and Performance regroup the area scores above. Analytics and SEO are read from tracking tags and search signals on the captured pages and are not part of the overall score, so these readings do not average to it."
      >
        <table className="pr-table">
          <thead>
            <tr>
              <th style={{ width: '24%' }}>Reading</th>
              <th style={{ width: '28%' }}>Score</th>
              <th style={{ width: '16%' }}>Verdict</th>
              <th>Based on</th>
            </tr>
          </thead>
          <tbody>
            {m.lenses.map((l) => (
              <tr key={l.key}>
                <td className="pr-table-title">{l.label}</td>
                <td>
                  {l.locked ? (
                    <span className="pr-muted">In the full report</span>
                  ) : (
                    <ScoreBar score={l.score} />
                  )}
                </td>
                <td>
                  {l.locked
                    ? '—'
                    : l.score === null
                      ? 'Not enough data'
                      : scoreVerdict(l.score).label}
                </td>
                <td className="pr-muted">{l.basis}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>

      <Block title="All checks by outcome" meta={plural(m.distribution.total, 'check')}>
        <DistributionChart d={m.distribution} />
      </Block>

      <div className="pr-two pr-block" style={{ breakInside: 'avoid' }}>
        <SeverityChart
          matrix={m.matrix}
          note={
            m.problems.hidden > 0
              ? `Covers the ${plural(m.problems.shown, 'problem')} shown in this free report; ${m.problems.hidden} more ${m.problems.hidden === 1 ? 'is' : 'are'} in the full report.`
              : undefined
          }
        />
        <CoverageChart rows={m.rows} />
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// 3 Findings

function Findings({ m, n, pack }: { m: PrintModel; n: number; pack: ReportPack }) {
  const entry = m.data.entryPage;
  const entryProblems = entry
    ? sortIssues(buildIssueItems(entry.findings)).filter((i) => i.severity !== null)
    : [];
  return (
    <Section
      n={n}
      id="findings"
      title="Findings"
      lede="Grouped by outcome and priority. Every finding shows what was captured, why it matters, the recommended change, any published benchmark and how confidently it was detected."
    >
      <Block title="How to read the findings">
        <table className="pr-table">
          <tbody>
            <tr>
              <td className="pr-table-title" style={{ width: '24%' }}>
                Observed
              </td>
              <td>{BASIS_EXPLANATION.observed}</td>
            </tr>
            <tr>
              <td className="pr-table-title">Likely, please verify</td>
              <td>{BASIS_EXPLANATION.likely}</td>
            </tr>
            <tr>
              <td className="pr-table-title">Not verified</td>
              <td>
                The check could not be run on the captured pages. It is listed with its reason and
                left out of every score, never counted as a failure.
              </td>
            </tr>
            <tr>
              <td className="pr-table-title">Hypothesis</td>
              <td>
                An interpretation of page content, such as who the store sells to. Useful for
                planning, not a measured fact.
              </td>
            </tr>
            <tr>
              <td className="pr-table-title">Benchmark</td>
              <td>
                A published result from other stores, with its source. A reference point, never a
                forecast for this store.
              </td>
            </tr>
          </tbody>
        </table>
      </Block>
      {entry ? (
        <Block
          title="The page you entered"
          meta={entry.score === null ? 'Not scored' : `Page score ${entry.score}`}
          intro={<span className="pr-url">{entry.url}</span>}
        >
          {entryProblems.length === 0 ? (
            <p className="pr-muted">No problems were found on this page.</p>
          ) : entry.sharedWithStore ? (
            <>
              <ProblemList items={entryProblems} />
              <p className="pr-muted pr-after-list">
                {entryProblems.every((i) => m.data.findings.some((f) => f.id === i.finding.id))
                  ? 'Each is described in full in its priority group below.'
                  : 'Those among this report’s findings are described in full in their priority group below; the full report describes the rest.'}
              </p>
            </>
          ) : (
            entryProblems.map((i) => (
              <FindingEntry key={i.finding.id} item={i} refs={packRefs(pack, i.finding.id)} />
            ))
          )}
        </Block>
      ) : null}

      {m.groups.map((g) => (
        <Block
          key={g.key}
          title={g.title}
          meta={plural(g.items.length, 'finding')}
          intro={g.intro}
          newPage={!m.restricted && g.key !== 'working' && g.items.length > 0}
        >
          {g.items.length === 0 ? (
            <p className="pr-muted" style={{ marginLeft: 'calc(var(--pr-rail) + var(--pr-gap))' }}>
              {!m.restricted
                ? 'None in this audit.'
                : g.key === 'working' && m.distribution.met > 0
                  ? metInFullReport(m.distribution.met)
                  : 'None among the findings in this report.'}
            </p>
          ) : g.key === 'working' ? (
            <WorkingTable items={g.items} />
          ) : (
            g.items.map((i) => (
              <FindingEntry key={i.finding.id} item={i} refs={packRefs(pack, i.finding.id)} />
            ))
          )}
        </Block>
      ))}

      {m.restricted ? (
        <p className="pr-notice">
          This is the free report: it shows the top {plural(m.data.findings.length, 'finding')}.
          {m.data.hiddenCount > 0
            ? ` ${plural(m.data.hiddenCount, 'more problem')} ${m.data.hiddenCount === 1 ? 'was' : 'were'} found.`
            : ''}{' '}
          The full report adds every finding, the evidence detail, audience and market analysis and
          the roadmap.
        </p>
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// 4 Evidence

const MEASUREMENT_STATUS: Record<string, string> = {
  yes: 'In place',
  partial: 'Partly in place',
  no: 'Not found',
  unknown: 'Not verified',
};

const PIXEL_STATUS: Record<string, string> = {
  firing: 'Seen firing',
  installed: 'Installed, not seen firing',
  missing: 'Not detected',
};

function EvidenceSection({ m, n, pack }: { m: PrintModel; n: number; pack: ReportPack }) {
  const steps = m.data.journey.steps;
  const shots = steps.flatMap((s) => (s.screenshot ? [{ ...s, shotUrl: s.screenshot.url }] : []));
  const pixels = m.insights?.pixels ?? null;
  const signals = m.insights?.signals ?? null;
  return (
    <Section
      n={n}
      id="evidence"
      title="Evidence"
      lede="What the audit captured, where it came from, and what it could not measure. Every table names its source."
    >
      <Block
        title="Pages captured"
        meta={plural(steps.length, 'page')}
        intro="Loaded by the audit’s browser like a first-time visitor. Load time is how long that browser took to load the page: a crawler measurement, not a Core Web Vital."
      >
        {steps.length === 0 ? (
          <p className="pr-muted">No page captures are stored for this audit.</p>
        ) : (
          <>
            <table className="pr-table">
              <thead>
                <tr>
                  <th style={{ width: '7%' }}>Ref</th>
                  <th style={{ width: '20%' }}>Step</th>
                  <th style={{ width: '10%' }}>Device</th>
                  <th>Address</th>
                  <th className="pr-right" style={{ width: '14%' }}>
                    Load time
                  </th>
                  <th className="pr-right" style={{ width: '11%' }}>
                    Pop-ups
                  </th>
                </tr>
              </thead>
              <tbody>
                {steps.map((s, idx) => (
                  <tr key={`${s.key}-${s.device}`}>
                    <td>
                      <span className="pr-ref">{pack.evidence[idx]?.ref}</span>
                    </td>
                    <td className="pr-table-title">{s.label}</td>
                    <td>{s.device === 'mobile' ? 'Mobile' : 'Desktop'}</td>
                    <td className="pr-url">{s.url}</td>
                    <td className="pr-right pr-num">
                      {s.loadTimeMs == null
                        ? 'Not measured'
                        : `${(s.loadTimeMs / 1000).toFixed(1)} s`}
                    </td>
                    <td className="pr-right pr-num">{s.popups.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shots.length > 0 ? (
              <div className="pr-thumbs">
                {shots.slice(0, 4).map((s) => (
                  <figure key={`${s.key}-${s.device}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.shotUrl} alt={`${s.label}: first screen`} />
                    <figcaption>
                      {s.label}, first screen on {s.device}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : null}
          </>
        )}
      </Block>

      {m.data.journey.measurement.length > 0 ? (
        <Block
          title="Measurement readiness"
          intro="Whether the store can see where shoppers leave and prove what a change did. Source: scripts on the captured pages."
        >
          <table className="pr-table">
            <thead>
              <tr>
                <th style={{ width: '24%' }}>Capability</th>
                <th style={{ width: '18%' }}>Status</th>
                <th>What was found</th>
              </tr>
            </thead>
            <tbody>
              {m.data.journey.measurement.map((x) => (
                <tr key={x.key}>
                  <td className="pr-table-title">{x.label}</td>
                  <td>{MEASUREMENT_STATUS[x.status] ?? x.status}</td>
                  <td>{x.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      ) : null}

      {!m.restricted && pixels ? (
        <Block
          title="Tracking tags and pixels"
          meta={`${pixels.firingCount} seen firing`}
          intro={
            pixels.networkObserved
              ? 'Source: network requests the captured pages sent, plus tag IDs in page code. Tags loaded only after cookie consent or sent server-side cannot be seen from outside the store.'
              : 'Network activity was not recorded for this audit, so whether tags fire is unavailable. Source: page code only.'
          }
        >
          <table className="pr-table">
            <thead>
              <tr>
                <th style={{ width: '24%' }}>Tag</th>
                <th style={{ width: '22%' }}>Status</th>
                <th style={{ width: '26%' }}>IDs seen</th>
                <th>Seen on</th>
              </tr>
            </thead>
            <tbody>
              {pixels.rows.map((r) => (
                <tr key={r.key}>
                  <td className="pr-table-title">{r.name}</td>
                  <td>{PIXEL_STATUS[r.status] ?? r.status}</td>
                  <td className="pr-num">{r.ids.length ? r.ids.join(', ') : '—'}</td>
                  <td>{r.firedOn.length ? r.firedOn.join(', ') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pixels.issues.length > 0 ? (
            <div className="pr-field">
              <span className="pr-label">Notes from the tag scan</span>
              <ul className="pr-bullets">
                {pixels.issues.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Block>
      ) : null}

      {!m.restricted && signals ? (
        <>
          <Block
            title="Analytics signals"
            intro="Source: page code of the captured pages. This reading can differ from the tag table above, which also uses network requests."
          >
            <SignalTable checks={signals.analytics.checks} />
            {signals.analytics.limitations.length > 0 ? (
              <div className="pr-field">
                <span className="pr-label">Limits</span>
                <ul className="pr-bullets">
                  {signals.analytics.limitations.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Block>
          <Block
            title="Search signals"
            intro="Source: titles, meta tags, headings, structured data and image text of the captured pages."
          >
            <SignalTable checks={signals.seo} />
          </Block>
        </>
      ) : null}

      {!m.restricted && !m.insights ? (
        <p className="pr-notice">
          The detailed page captures for this audit are no longer available, so tracking, search and
          audience details cannot be shown. Findings and scores above are unaffected.
        </p>
      ) : null}

      <Block
        title="Checks not verified"
        meta={plural(m.distribution.notVerified, 'check')}
        intro="These checks have no outcome. They are excluded from every score and are not problems."
      >
        {m.notVerified.length > 0 ? (
          <NotVerifiedTable findings={m.notVerified} />
        ) : m.distribution.notVerified > 0 ? (
          <p className="pr-muted">
            {plural(m.distribution.notVerified, 'check')} could not be verified. The full report
            lists each one with its reason.
          </p>
        ) : (
          <p className="pr-muted">Every check could be verified.</p>
        )}
      </Block>
    </Section>
  );
}

function SignalTable({
  checks,
}: {
  checks: Array<{
    key: string;
    label: string;
    status: 'pass' | 'fail' | 'not_detectable';
    detail: string;
  }>;
}) {
  return (
    <table className="pr-table">
      <thead>
        <tr>
          <th style={{ width: '34%' }}>Signal</th>
          <th style={{ width: '17%' }}>Outcome</th>
          <th>What was found</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((c) => (
          <tr key={c.key}>
            <td className="pr-table-title">{c.label}</td>
            <td>
              <OutcomeMark status={c.status} />
            </td>
            <td>{c.detail}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------------------------
// 5 Audience and market hypotheses

function Hypotheses({ m, n }: { m: PrintModel; n: number }) {
  const audience = m.data.features.demographics ? (m.insights?.audience ?? null) : null;
  const markets = m.data.features.markets ? (m.insights?.markets ?? null) : null;
  const multi = m.data.features.markets ? (m.insights?.multiMarket ?? null) : null;
  return (
    <Section
      n={n}
      id="hypotheses"
      title="Audience and market hypotheses"
      lede="Interpretations of what the store’s pages say about its customers and markets. They come from page text, prices and payment options, not from customer or sales data, so treat each one as a hypothesis to confirm."
    >
      {audience ? (
        <>
          {audience.observed.length > 0 ? (
            <Block
              title="Observed on the store"
              intro="Facts read directly from the captured pages."
            >
              <table className="pr-table">
                <tbody>
                  {audience.observed.map((o) => (
                    <tr key={o.label}>
                      <td className="pr-table-title" style={{ width: '30%' }}>
                        {o.label}
                      </td>
                      <td>{o.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Block>
          ) : null}
          <Block
            title="Audience hypotheses"
            meta={plural(audience.hypotheses.length, 'hypothesis', 'hypotheses')}
            intro={audience.summary ?? 'The evidence is too thin for a one-line customer summary.'}
          >
            {audience.hypotheses.length === 0 ? (
              <p className="pr-muted">No audience hypothesis met the evidence threshold.</p>
            ) : (
              <table className="pr-table">
                <thead>
                  <tr>
                    <th style={{ width: '17%' }}>Dimension</th>
                    <th style={{ width: '35%' }}>Hypothesis</th>
                    <th style={{ width: '12%' }}>Confidence</th>
                    <th>Evidence, and what to do if confirmed</th>
                  </tr>
                </thead>
                <tbody>
                  {audience.hypotheses.map((h) => (
                    <tr key={h.key}>
                      <td className="pr-table-title">{h.dimension}</td>
                      <td>{h.statement}</td>
                      <td>{h.confidence.charAt(0).toUpperCase() + h.confidence.slice(1)}</td>
                      <td>
                        {h.evidence.join('; ')}
                        {h.actions?.length ? (
                          <div className="pr-muted" style={{ marginTop: '1mm' }}>
                            If confirmed: {h.actions.join(' ')}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {audience.unknowns.length > 0 ? (
              <div className="pr-field">
                <span className="pr-label">Cannot be known from the pages</span>
                <ul className="pr-bullets">
                  {audience.unknowns.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Block>
        </>
      ) : null}

      {multi ? (
        <Block
          title="Markets"
          meta={plural(multi.markets.length, 'market')}
          intro={`Payment methods shoppers in each market expect, checked against what the store shows. Captured from ${multi.capturedFrom}.`}
        >
          <table className="pr-table">
            <thead>
              <tr>
                <th style={{ width: '22%' }}>Market</th>
                <th style={{ width: '12%' }}>Share</th>
                <th>Expected payment methods seen on the store</th>
              </tr>
            </thead>
            <tbody>
              {multi.markets.map((mk) => (
                <tr key={mk.code}>
                  <td className="pr-table-title">
                    {mk.name}
                    {mk.generic ? <div className="pr-muted pr-small">General practices</div> : null}
                  </td>
                  <td className="pr-num">{mk.share == null ? 'Not given' : `${mk.share}%`}</td>
                  <td>
                    {mk.payments.length === 0
                      ? '—'
                      : mk.payments
                          .map((p) => `${p.name}: ${p.seen ? 'seen' : 'not seen'}`)
                          .join('; ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      ) : markets?.market ? (
        <Block
          title={`Market: ${markets.market.name}`}
          intro={markets.basis ? `How the market was determined: ${markets.basis}` : undefined}
        >
          <table className="pr-table">
            <thead>
              <tr>
                <th style={{ width: '26%' }}>Payment method</th>
                <th style={{ width: '16%' }}>On the store</th>
                <th>Why shoppers there expect it</th>
              </tr>
            </thead>
            <tbody>
              {markets.payments.map((p) => (
                <tr key={p.key}>
                  <td className="pr-table-title">{p.name}</td>
                  <td>{p.seen ? 'Seen' : 'Not seen'}</td>
                  <td>{p.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {markets.crossBorder.likely && markets.crossBorder.evidence.length > 0 ? (
            <div className="pr-field">
              <span className="pr-label">Cross-border signals</span>
              <ul className="pr-bullets">
                {markets.crossBorder.evidence.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Block>
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// 6 Roadmap

function Roadmap({ n, pack }: { n: number; pack: ReportPack }) {
  return (
    <Section
      n={n}
      id="roadmap"
      title="Roadmap"
      lede="The problems above as a 30–60–90 day plan, in the same phases and with the same R numbers as the 30–60–90 Day Growth Roadmap. Phases follow each change’s priority; timing depends on the team’s capacity."
    >
      {pack.phases.map((p) => (
        <Block
          key={p.key}
          title={`${p.days}: ${p.title}`}
          meta={plural(p.items.length, 'change')}
          intro={p.intro}
        >
          {p.items.length === 0 ? (
            <p className="pr-muted" style={{ marginLeft: 'calc(var(--pr-rail) + var(--pr-gap))' }}>
              Nothing at this level.
            </p>
          ) : (
            <RoadmapTable items={p.items} />
          )}
        </Block>
      ))}

      {pack.experiments.length > 0 ? (
        <Block
          title="Tests to validate the biggest changes"
          intro="Hypotheses to prove with a split test before rolling a change out. The Experimentation Backlog adds guardrails and the decision rule for each."
        >
          <table className="pr-table">
            <thead>
              <tr>
                <th style={{ width: '8%' }}>Ref</th>
                <th style={{ width: '46%' }}>Hypothesis</th>
                <th style={{ width: '24%' }}>Primary metric</th>
                <th>Linked to</th>
              </tr>
            </thead>
            <tbody>
              {pack.experiments.slice(0, 5).map((x) => (
                <tr key={x.ref}>
                  <td>
                    <span className="pr-ref">{x.ref}</span>
                  </td>
                  <td>{x.hypothesis}</td>
                  <td>{x.primaryMetric}</td>
                  <td>
                    <span className="pr-ref">{x.findingRef}</span>
                    <span className="pr-ref">{x.roadmapRef}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      ) : null}
    </Section>
  );
}

/** Roadmap rows: reference, the change, its finding, KPI and how it is validated. */
export function RoadmapTable({ items }: { items: ReportPack['roadmap'] }) {
  return (
    <table className="pr-table">
      <thead>
        <tr>
          <th style={{ width: '7%' }}>Ref</th>
          <th style={{ width: '38%' }}>Action</th>
          <th style={{ width: '8%' }}>Finding</th>
          <th style={{ width: '25%' }}>KPI</th>
          <th>Validation</th>
        </tr>
      </thead>
      <tbody>
        {items.map((r) => (
          <tr key={r.ref}>
            <td>
              <span className="pr-ref">{r.ref}</span>
            </td>
            <td>
              <div className="pr-table-title">{r.finding.personalizedTitle ?? r.finding.title}</div>
              <div className="pr-muted" style={{ marginTop: '0.6mm' }}>
                {r.action}
              </div>
              <div className="pr-small pr-muted" style={{ marginTop: '0.6mm' }}>
                {categoryName(r.finding.category)}, effort {r.finding.effort} of 5, priority{' '}
                {r.level}
              </div>
            </td>
            <td>
              <span className="pr-ref">{r.findingRef}</span>
            </td>
            <td>{r.kpi}</td>
            <td>
              {r.experiment ? (
                <>
                  A/B test <span className="pr-ref">{r.experiment}</span>
                </>
              ) : (
                'Fix, then compare the KPI before and after.'
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------------------------------------
// 7 About this report

function About({ m, n, shareUrl }: { m: PrintModel; n: number; shareUrl: string | null }) {
  const totalWeight = CHECK_CATEGORIES.reduce((s, c) => s + CATEGORY_WEIGHTS[c], 0);
  return (
    <Section n={n} id="about" title="About this report">
      <Block title="How the audit was made">
        <p className="pr-prose">
          StoreLens loaded the store’s public pages in a browser on mobile (390×844) and desktop
          (1440×900), recorded what each page showed and loaded, and ran its checks on those
          captures. Checks that could not be verified are listed as such rather than guessed.
        </p>
      </Block>
      <Block title="How the scores are weighted">
        <table className="pr-table">
          <tbody>
            {CHECK_CATEGORIES.map((c) => (
              <tr key={c}>
                <td className="pr-table-title" style={{ width: '40%' }}>
                  {categoryName(c)}
                </td>
                <td className="pr-num">
                  {CATEGORY_WEIGHTS[c] > 0
                    ? `${percent(CATEGORY_WEIGHTS[c] / totalWeight)} of the overall score`
                    : 'Reported, not part of the overall score'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Block>
      <Block title="Limits of this audit">
        <ul className="pr-bullets">
          {m.strategy.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Block>
      {m.restricted ? null : (
        <Block
          title="The report pack"
          intro="This report has four companion documents. Finding (F), roadmap (R), experiment (X) and evidence (E) numbers are the same in every document."
        >
          <table className="pr-table">
            <tbody>
              {COMPANION_DOCUMENTS.map((d) => (
                <tr key={d}>
                  <td className="pr-table-title" style={{ width: '36%' }}>
                    {REPORT_DOCUMENT_TITLES[d]}
                  </td>
                  <td>{REPORT_DOCUMENT_PURPOSE[d]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      )}
      {shareUrl ? (
        <Block title="Online version">
          <p className="pr-prose">
            The same report, with its evidence images at full size:{' '}
            <span className="pr-url" style={{ color: 'var(--pr-ink)' }}>
              {shareUrl}
            </span>
          </p>
          <p className="pr-small pr-muted" style={{ marginTop: '1.5mm' }}>
            Anyone with this link can open the report. Share it only with people who should see it.
          </p>
        </Block>
      ) : null}
      <p className="pr-end">
        {REPORT_TITLE} for {m.store.name}, generated by StoreLens from the audit of {m.date}.
      </p>
    </Section>
  );
}
