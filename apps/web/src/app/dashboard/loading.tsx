import { PageLoading } from '@/components/page-loading';

// Nothing in this segment calls notFound(), so streaming its loading state cannot hide a 404.
export default function Loading() {
  return <PageLoading />;
}
