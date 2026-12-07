import { PageLoading } from '@/components/page-loading';

// Staff-only pages (the layout's access check runs before this boundary). An unknown user id
// shows the not-found page with a 200 status once this streams, acceptable for private pages.
export default function Loading() {
  return <PageLoading />;
}
