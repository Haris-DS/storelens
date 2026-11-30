'use client';

import { Button, Card, CardContent } from '@storelens/ui';

/** Error state for a dashboard section; the shell and sidebar stay usable. */
export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card>
      <CardContent className="p-8 text-center">
        <h2 className="text-lg font-semibold">This dashboard could not load</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Something went wrong while preparing the data. Your audits are not affected.
        </p>
        <Button className="mt-4" onClick={reset}>
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
