import type { LaunchOptions } from 'playwright';

/**
 * The only environment variables the browser process may see. The worker's own environment
 * holds production credentials (database, storage and AI keys); Chromium renders untrusted
 * store pages and must never inherit them.
 */
const BROWSER_ENV_ALLOWLIST = [
  'PATH',
  'HOME',
  'TMPDIR',
  'TMP',
  'TEMP',
  'LANG',
  'LANGUAGE',
  'LC_ALL',
  'LC_CTYPE',
  'TZ',
  'FONTCONFIG_PATH',
  'FONTCONFIG_FILE',
  'XDG_CONFIG_HOME',
  'XDG_CACHE_HOME',
  'XDG_DATA_HOME',
  'XDG_RUNTIME_DIR',
  'DISPLAY',
  'WAYLAND_DISPLAY',
] as const;

export function browserEnv(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of BROWSER_ENV_ALLOWLIST) {
    const value = source[key];
    if (value !== undefined) env[key] = value;
  }
  return env;
}

/**
 * Options for every Chromium the worker starts: headless, Chromium's own sandbox on (the worker
 * workflow turns it off, with a warning, only when the runner cannot provide one), and a
 * minimal environment without credentials. `proxy` routes all of its traffic through the
 * audit browser's SSRF proxy (guard-proxy.ts).
 */
export function browserLaunchOptions(
  opts: { sandbox?: boolean; args?: string[]; proxy?: string } = {},
  source: NodeJS.ProcessEnv = process.env,
): LaunchOptions {
  return {
    headless: true,
    chromiumSandbox: opts.sandbox ?? true,
    env: browserEnv(source),
    ...(opts.args ? { args: opts.args } : {}),
    ...(opts.proxy ? { proxy: { server: opts.proxy } } : {}),
  };
}
