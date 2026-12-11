import type { FindingView } from '@storelens/shared';
import {
  BASIS_LABEL,
  benchmarkText,
  categoryName,
  evidenceBasis,
  evidenceLines,
  notVerifiedReason,
  pageLabel,
  SEVERITY_LABEL,
} from '@/lib/print-report';
import type { IssueItem } from '@/lib/report-model';
import type { ReportPack } from '@/lib/report-pack';
import { OutcomeMark } from './print-charts';

/** Title as the merchant reads it everywhere else (personalized wording when the audit made one). */
const titleOf = (f: FindingView) => f.personalizedTitle ?? f.title;
const whyOf = (f: FindingView) => f.personalizedWhy ?? f.whyItMatters;

function Evidence({ finding }: { finding: FindingView }) {
  const lines = evidenceLines(finding);
  if (lines.length === 0) {
    return <p className="pr-muted">No evidence was recorded for this check.</p>;
  }
  const shots = lines.filter((l) => l.screenshotUrl);
  return (
    <div className="pr-evidence">
      {lines.map((l, i) => (
        <div className="pr-evidence-line" key={i}>
          <p>
            {l.note}
            {l.measurement ? <span className="pr-num"> {l.measurement}.</span> : null}
            {l.quote ? (
              <>
                {' '}
                <q>{l.quote}</q>
              </>
            ) : null}
          </p>
          <p className="pr-url">
            {l.page}
            {l.device ? `, ${l.device.toLowerCase()}` : ''}: {l.url}
          </p>
        </div>
      ))}
      {shots.length > 0 ? (
        <div className="pr-shots">
          {shots.map((l, i) => (
            <figure className="pr-shot" key={i}>
              {/* Evidence crops come from the audit's own storage at arbitrary sizes. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={l.screenshotUrl ?? ''} alt={l.note} />
              <figcaption>
                Captured {l.page.toLowerCase()}
                {l.device ? ` on ${l.device.toLowerCase()}` : ''}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A finding's references in the report pack (F, E, R, X). */
export interface FindingRefs {
  finding: string;
  evidence: string[];
  roadmap: string | null;
  experiment: string | null;
}

export function packRefs(pack: ReportPack, findingId: string): FindingRefs | undefined {
  const f = pack.findings.find((x) => x.item.finding.id === findingId);
  return f
    ? { finding: f.ref, evidence: f.evidence, roadmap: f.roadmap, experiment: f.experiment }
    : undefined;
}

/** One finding: the same structure for every priority, outcome and evidence basis. */
export function FindingEntry({ item, refs }: { item: IssueItem; refs?: FindingRefs }) {
  const f = item.finding;
  const basis = evidenceBasis(f);
  const benchmark = benchmarkText(f);
  return (
    <article className="pr-finding" data-check={f.checkId}>
      <div className="pr-keep">
        <div className="pr-finding-head">
          <div>
            {item.severity ? (
              <span className={`pr-sev pr-sev--${item.severity}`}>
                {SEVERITY_LABEL[item.severity]} priority
              </span>
            ) : (
              <span className="pr-sev pr-sev--met">Working</span>
            )}
          </div>
          <div>
            <h4 className="pr-finding-title">
              {refs ? <span className="pr-ref">{refs.finding}</span> : null} {titleOf(f)}
            </h4>
            {refs ? (
              <p className="pr-refs">
                <span>
                  Evidence{' '}
                  {refs.evidence.length > 0
                    ? refs.evidence.map((e) => (
                        <span key={e} className="pr-ref">
                          {e}
                        </span>
                      ))
                    : 'site-wide'}
                </span>
                {refs.roadmap ? (
                  <span>
                    Roadmap <span className="pr-ref">{refs.roadmap}</span>
                  </span>
                ) : null}
                {refs.experiment ? (
                  <span>
                    Experiment <span className="pr-ref">{refs.experiment}</span>
                  </span>
                ) : null}
              </p>
            ) : null}
            <dl className="pr-finding-facts">
              <div>
                <dt>Outcome</dt>
                <dd>
                  <OutcomeMark status={f.status} />
                </dd>
              </div>
              <div>
                <dt>Evidence</dt>
                <dd>{BASIS_LABEL[basis]}</dd>
              </div>
              <div>
                <dt>Confidence</dt>
                <dd className="pr-num">{Math.round(f.confidence * 100)}%</dd>
              </div>
              <div>
                <dt>Area</dt>
                <dd>{categoryName(f.category)}</dd>
              </div>
              <div>
                <dt>Where</dt>
                <dd>
                  {pageLabel(f.pageType)}
                  {f.device ? `, ${f.device}` : ''}
                </dd>
              </div>
            </dl>
            {f.summary ? <p className="pr-finding-summary">{f.summary}</p> : null}
          </div>
        </div>
      </div>

      <div className="pr-field">
        <span className="pr-label">Evidence</span>
        <Evidence finding={f} />
      </div>
      <div className="pr-field">
        <span className="pr-label">Why it matters</span>
        <p className="pr-prose">{whyOf(f)}</p>
      </div>
      {f.status !== 'pass' ? (
        <div className="pr-field">
          <span className="pr-label">Recommended action</span>
          <p className="pr-prose">{f.fixGuide.what}</p>
        </div>
      ) : null}
      <div className="pr-field">
        <span className="pr-label">Business relevance</span>
        <div className="pr-prose">
          {benchmark ? (
            <>
              <p>{benchmark.text}</p>
              <p className="pr-small pr-muted">
                Source: {benchmark.source} <span className="pr-url">({benchmark.url})</span>
              </p>
            </>
          ) : (
            <p>
              No published benchmark exists for this change. Its effect has to be measured on this
              store.
            </p>
          )}
          {f.isAov ? <p className="pr-small pr-muted">Affects average order value.</p> : null}
        </div>
      </div>
    </article>
  );
}

/** Passed checks: compact, since there is nothing to change. */
export function WorkingTable({ items }: { items: IssueItem[] }) {
  return (
    <table className="pr-table">
      <thead>
        <tr>
          <th style={{ width: '38%' }}>Check</th>
          <th style={{ width: '18%' }}>Area</th>
          <th>What was seen</th>
          <th style={{ width: '13%' }}>Evidence</th>
        </tr>
      </thead>
      <tbody>
        {items.map(({ finding: f }) => (
          <tr key={f.id}>
            <td className="pr-table-title">{titleOf(f)}</td>
            <td>{categoryName(f.category)}</td>
            <td>{f.evidence[0]?.note ?? f.summary ?? '—'}</td>
            <td>{BASIS_LABEL[evidenceBasis(f)]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Checks that could not be run: listed with their reason, never as problems. */
export function NotVerifiedTable({ findings }: { findings: FindingView[] }) {
  return (
    <table className="pr-table">
      <thead>
        <tr>
          <th style={{ width: '38%' }}>Check</th>
          <th style={{ width: '18%' }}>Area</th>
          <th>Why it could not be verified</th>
        </tr>
      </thead>
      <tbody>
        {findings.map((f) => (
          <tr key={f.id}>
            <td className="pr-table-title">{titleOf(f)}</td>
            <td>{categoryName(f.category)}</td>
            <td>{notVerifiedReason(f)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
