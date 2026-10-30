import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { createServerSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /auth/signout */
export async function POST(): Promise<Response> {
  const supabase = await createServerSupabase();
  await supabase?.auth.signOut();
  return NextResponse.redirect(new URL('/', env().NEXT_PUBLIC_APP_URL), { status: 303 });
}
