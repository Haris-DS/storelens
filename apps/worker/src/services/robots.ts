import robotsParser from 'robots-parser';
import type { SafeHttpClient } from '../net/http.js';

export interface RobotsPolicy {
  /** Whether our crawler may fetch the URL (ADR-010 cart exception applied). */
  canFetch(url: string): boolean;
  /** Whether robots.txt was found and parsed. */
  loaded: boolean;
  /** True when the homepage itself is disallowed (audit must stop). */
  homepageDisallowed: boolean;
}

/** Paths we fetch even when robots.txt disallows them (ADR-010); never /checkout. */
const CART_EXCEPTIONS = [/^\/cart\/?$/, /^\/cart\.js$/, /^\/cart\/add\.js$/];
const NEVER = [/^\/checkout/, /^\/admin/, /^\/account/];

export async function loadRobotsPolicy(
  origin: string,
  http: SafeHttpClient,
  userAgent: string,
): Promise<RobotsPolicy> {
  const robotsUrl = new URL('/robots.txt', origin).toString();
  let parser: ReturnType<typeof robotsParser> | null = null;
  try {
    const res = await http.fetch(robotsUrl, { timeoutMs: 8_000, maxBodyBytes: 200_000 });
    if (
      res.status === 200 &&
      /text\/plain|text\/html|octet-stream/i.test(res.contentType ?? 'text/plain')
    ) {
      parser = robotsParser(robotsUrl, res.body);
    }
  } catch {
    parser = null;
  }

  // Our UA token for robots matching (robots.txt matches on product tokens).
  const token = /StoreLensBot/i.test(userAgent) ? 'StoreLensBot' : userAgent;

  const canFetch = (url: string): boolean => {
    let pathname: string;
    try {
      pathname = new URL(url).pathname;
    } catch {
      return false;
    }
    if (NEVER.some((re) => re.test(pathname))) return false;
    if (!parser) return true;
    if (CART_EXCEPTIONS.some((re) => re.test(pathname))) return true;
    const allowed = parser.isAllowed(url, token);
    return allowed !== false;
  };

  return {
    canFetch,
    loaded: parser !== null,
    homepageDisallowed: !canFetch(new URL('/', origin).toString()),
  };
}
