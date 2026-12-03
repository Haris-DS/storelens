import { Container, Spinner } from '@storelens/ui';

export default function Loading() {
  return (
    <Container className="flex min-h-dvh items-center justify-center py-32 text-muted-foreground">
      <Spinner className="mr-2" /> Loading…
    </Container>
  );
}
