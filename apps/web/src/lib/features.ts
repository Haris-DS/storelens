import 'server-only';

/**
 * Feature flags for the Growth Suite modules. The free public audit never depends on any of
 * them. Values: "true"/"1" on, "false"/"0" off; unset = on in development/test, off in
 * production, so a deploy ships nothing new until the flag is turned on in Vercel.
 *
 * Read from process.env directly (not the validated env()) so flag checks never fail on an
 * unrelated missing variable.
 */
export const FEATURES = {
  /** /app shell with the sidebar (Overview, Theme Audit). */
  appShell: 'FEATURE_APP_SHELL',
  /** Analytics dashboard (KPIs, trends, funnel, tables, devices). */
  analytics: 'FEATURE_ANALYTICS',
  /** Demographics dashboard (age, gender, geo, technology, segments). */
  demographics: 'FEATURE_DEMOGRAPHICS',
} as const;

export type FeatureName = keyof typeof FEATURES;

export function parseFlag(value: string | undefined, nodeEnv: string | undefined): boolean {
  const v = value?.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'on') return true;
  if (v === 'false' || v === '0' || v === 'off') return false;
  return nodeEnv !== 'production';
}

export function isEnabled(name: FeatureName): boolean {
  // Analytics/demographics live inside the shell: no shell, no dashboards.
  if (name !== 'appShell' && !isEnabled('appShell')) return false;
  return parseFlag(process.env[FEATURES[name]], process.env.NODE_ENV);
}
