import { PageLoading } from '@/components/page-loading';

// Signed-in pages only. An unknown scan or Shopify connection id shows the not-found page with a
// 200 status once this streams, which is acceptable for private, non-indexed pages.
export default function Loading() {
  return <PageLoading />;
}
