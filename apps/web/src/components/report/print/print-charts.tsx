import type { CategoryRow, Distribution, LedgerCell } from '@/lib/print-report';
import { OUTCOME_LABEL, SEVERITY_LABEL } from '@/lib/print-report';
import type { Severity } from '@/lib/report-model';

/** Charts of the printed report: plain HTML/CSS, sized from the audit's own counts. */

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

export function Cell({ kind }: { kind: LedgerCell }) {
  return <span className={`pr-cell pr-cell--${kind}`} aria-hidden />;
}

export function OutcomeMark({ status }: { status: LedgerCell }) {
  return (
    <span className="pr-outcome">
      <Cell kind={status} />
      {OUTCOME_LABEL[status]}
    </span>
  );
}

export function LedgerKey() {
  return (
    <div className="pr-key">
      {(['fail', 'warning', 'pass', 'not_detectable'] as const).map((k) => (
        <span key={k}>
          <Cell kind={k} /> {OUTCOME_LABEL[k]}
        </span>
      ))}
    </div>
  );
}

/** One square per check, grouped by area. Unverified checks are hatched, never coloured. */
export function Ledger({
  rows,
  scores,
}: {
  rows: Array<{ key: string; label: string; cells: LedgerCell[] }>;
  scores: Record<string, number | null>;
}) {
  return (
    <div>
      <div
        className="pr-ledger"
        role="img"
        aria-label="Every check in this audit, by area and outcome"
      >
        {rows.map((r) => (
          <div className="pr-ledger-row" key={r.key}>
            <span className="pr-ledger-label">{r.label}</span>
            <span className="pr-ledger-cells">
              {r.cells.map((c, i) => (
                <Cell key={i} kind={c} />
              ))}
            </span>
            <span className="pr-ledger-score">
              {scores[r.key] == null ? 'Not scored' : `${scores[r.key]}`}
            </span>
          </div>
        ))}
      </div>
      <LedgerKey />
    </div>
  );
}

/** All checks in one bar: met, partly met, not met, not verified. */
export function DistributionChart({ d }: { d: Distribution }) {
  const parts: Array<{ kind: LedgerCell; n: number; fill: string }> = [
    { kind: 'pass', n: d.met, fill: 'pr-fill-pass' },
    { kind: 'warning', n: d.partly, fill: 'pr-fill-warning' },
    { kind: 'fail', n: d.notMet, fill: 'pr-fill-fail' },
    { kind: 'not_detectable', n: d.notVerified, fill: 'pr-fill-nd' },
  ];
  return (
    <div className="pr-chart">
      <div className="pr-dist" role="img" aria-label={`${d.total} checks by outcome`}>
        {parts.map((p) =>
          p.n > 0 ? (
            <span key={p.kind} className={p.fill} style={{ width: `${pct(p.n, d.total)}%` }} />
          ) : null,
        )}
      </div>
      <div className="pr-dist-key">
        {parts.map((p) => (
          <div key={p.kind}>
            <Cell kind={p.kind} />
            <span>
              <strong>{p.n}</strong>
              {OUTCOME_LABEL[p.kind]} ({Math.round(pct(p.n, d.total))}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Problems per priority rating, split into not met and partly met. */
export function SeverityChart({
  matrix,
  note,
}: {
  matrix: Array<{ severity: Severity; notMet: number; partly: number }>;
  /** Extra caption, e.g. when the chart covers only the problems a free report shows. */
  note?: string;
}) {
  const max = Math.max(1, ...matrix.map((m) => m.notMet + m.partly));
  return (
    <div className="pr-chart">
      <h4 className="pr-chart-title">Problems by priority</h4>
      <p className="pr-chart-note">Dark: not met. Light: partly met.{note ? ` ${note}` : ''}</p>
      {matrix.map((m) => (
        <div className="pr-hbar" key={m.severity}>
          <span>{SEVERITY_LABEL[m.severity]}</span>
          <span className="pr-bar" style={{ background: 'transparent' }}>
            <span className="pr-fill-fail" style={{ width: `${pct(m.notMet, max)}%` }} />
            <span className="pr-fill-warning" style={{ width: `${pct(m.partly, max)}%` }} />
          </span>
          <span className="pr-num">{m.notMet + m.partly}</span>
        </div>
      ))}
    </div>
  );
}

/** Verified versus not verified checks per area. */
export function CoverageChart({ rows }: { rows: CategoryRow[] }) {
  const shown = rows.filter((r) => r.total > 0);
  return (
    <div className="pr-chart">
      <h4 className="pr-chart-title">Audit coverage by area</h4>
      <p className="pr-chart-note">
        Solid: verified checks. Hatched: checks that could not be verified.
      </p>
      {shown.map((r) => (
        <div className="pr-hbar" key={r.key}>
          <span>{r.label}</span>
          <span className="pr-bar">
            <span
              className="pr-fill-verified"
              style={{ width: `${pct(r.total - r.notVerified, r.total)}%` }}
            />
            <span className="pr-fill-nd" style={{ width: `${pct(r.notVerified, r.total)}%` }} />
          </span>
          <span className="pr-num">
            {r.total - r.notVerified}/{r.total}
          </span>
        </div>
      ))}
    </div>
  );
}

/** A 0–100 score as a bar, or a hatched bar when the area could not be scored. */
export function ScoreBar({ score }: { score: number | null }) {
  return (
    <span className="pr-score-cell">
      {score == null ? (
        <span className="pr-bar pr-bar--empty" />
      ) : (
        <span className="pr-bar">
          <span
            className="pr-fill-ink"
            style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
          />
        </span>
      )}
      <span className="pr-num">{score == null ? '—' : score}</span>
    </span>
  );
}

/** Mini stacked bar of a category's outcomes (not met, partly met, met, not verified). */
export function OutcomeStrip({ row }: { row: CategoryRow }) {
  if (row.total === 0) return <span className="pr-muted">No checks</span>;
  return (
    <span className="pr-bar" style={{ minWidth: '30mm' }}>
      <span className="pr-fill-fail" style={{ width: `${pct(row.failed, row.total)}%` }} />
      <span className="pr-fill-warning" style={{ width: `${pct(row.warning, row.total)}%` }} />
      <span className="pr-fill-pass" style={{ width: `${pct(row.passed, row.total)}%` }} />
      <span className="pr-fill-nd" style={{ width: `${pct(row.notVerified, row.total)}%` }} />
    </span>
  );
}
