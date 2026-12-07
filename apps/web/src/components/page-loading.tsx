import { Container, Spinner } from '@storelens/ui';

/**
 * Full-page loading state for streamed pages. It fills the screen so the footer never jumps when
 * the content arrives (#41).
 *
 * Deliberately not a root `app/loading.tsx`: a loading boundary commits the HTTP status (200)
 * before the page renders, so `notFound()` below it can only show the not-found UI with a 200
 * (a "soft 404"). It is used by segment `loading.tsx` files whose pages never 404, and as a
 * Suspense fallback after a page has done its access checks.
 */
export function PageLoading() {
  return (
    <Container className="flex min-h-dvh items-center justify-center py-32 text-muted-foreground">
      <Spinner className="mr-2" /> Loading…
    </Container>
  );
}
