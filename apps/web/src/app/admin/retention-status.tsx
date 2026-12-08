import type { RetentionStatus } from '@storelens/shared';
import { Card, CardContent } from '@storelens/ui';
import { formatDate } from '@/lib/admin';
import { describeRetention } from '@/lib/retention-summary';

/** Admin overview: when the daily retention clean-up last ran and what it found or deleted. */
export function RetentionStatusCard({
  status,
  overdue,
}: {
  status: RetentionStatus | null;
  overdue: boolean;
}) {
  const { headline, tone, detail } = describeRetention(status, overdue);
  const lastSuccess = status?.lastSuccessAt ? new Date(status.lastSuccessAt) : null;
  return (
    <Card>
      <CardContent className="space-y-1 p-4">
        <div className="text-xs text-muted-foreground">Data clean-up (daily)</div>
        <div className={`text-base font-semibold ${tone}`}>{headline}</div>
        {detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
        <p className={`text-xs ${overdue ? 'text-destructive' : 'text-muted-foreground'}`}>
          {lastSuccess
            ? `Last successful run: ${formatDate(lastSuccess)}.`
            : 'No successful run yet.'}
          {overdue ? ' Overdue: it should run at least once a day.' : ''}
        </p>
      </CardContent>
    </Card>
  );
}
