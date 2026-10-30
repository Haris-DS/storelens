import Link from 'next/link';
import { Button, Container } from '@storelens/ui';

export default function NotFound() {
  return (
    <Container className="py-24 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-primary">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">We couldn’t find that page</h1>
      <p className="mt-3 text-muted-foreground">
        The link may have expired or you may not have access to it.
      </p>
      <div className="mt-6">
        <Link href="/">
          <Button>Audit a store</Button>
        </Link>
      </div>
    </Container>
  );
}
