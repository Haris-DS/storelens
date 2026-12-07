import { describe, expect, it } from 'vitest';
import type { ErrorEvent } from '@sentry/nextjs';
import {
  MAX_SCRUB_CHARS,
  SENTRY_DATA_COLLECTION,
  SENTRY_PRIVACY_OPTIONS,
  scrubBreadcrumb,
  scrubEvent,
  scrubSpan,
  scrubText,
} from '@/lib/sentry-privacy';

describe('scrubText', () => {
  it('drops query strings and fragments from URLs and paths', () => {
    expect(scrubText('GET https://app.test/auth/callback?code=abc&token_hash=xyz failed')).toBe(
      'GET https://app.test/auth/callback failed',
    );
    expect(scrubText('/billing/success?session_id=cs_123#top')).toBe('/billing/success');
    expect(scrubText('https://app.test?ref=mail')).toBe('https://app.test');
    expect(scrubText('Is this right? See /docs/setup.')).toBe('Is this right? See /docs/setup.');
  });

  it('stays fast on huge or hostile text, and never leaves half an email after cutting it', () => {
    const hostile = [
      'a'.repeat(50_000),
      'a.'.repeat(25_000),
      '/'.repeat(50_000),
      `a@b.${'c.'.repeat(25_000)}`,
      `${'a+'.repeat(25_000)}://`,
    ];
    const started = performance.now();
    for (const text of hostile) {
      expect(scrubText(text).length).toBeLessThanOrEqual(MAX_SCRUB_CHARS + ' [truncated]'.length);
    }
    // Unbounded patterns took seconds on each of these.
    expect(performance.now() - started).toBeLessThan(1_000);

    // The cut falls inside the address ("jane.doe@exa"), which then no longer looks like one.
    const out = scrubText(`${'word '.repeat(1_636)}jane.doe@example.com wrote`);
    expect(out).not.toContain('jane');
    expect(out.endsWith('word [truncated]')).toBe(true);
  });

  it('masks report share tokens and pixel keys, keeps route patterns', () => {
    expect(scrubText('https://app.test/r/Zk3_secretToken/print')).toBe(
      'https://app.test/r/[redacted]/print',
    );
    expect(scrubText('POST /api/shopify/pixels/pk_live123')).toBe(
      'POST /api/shopify/pixels/[redacted]',
    );
    expect(scrubText('GET /r/[token]')).toBe('GET /r/[token]');
  });

  it('redacts email addresses and URL credentials', () => {
    expect(scrubText('User jane.doe+shop@example.co.uk not found')).toBe('User [email] not found');
    expect(scrubText('connect postgres://admin:hunter2@db.internal:5432/app')).toBe(
      'connect postgres://[redacted]@db.internal:5432/app',
    );
  });
});

describe('scrubEvent', () => {
  it('keeps only the method and bare URL of the request and drops the user', () => {
    const event: ErrorEvent = {
      type: undefined,
      request: {
        method: 'POST',
        url: 'https://app.test/api/audits?email=jane@example.com',
        headers: { cookie: 'sb-access-token=secret', authorization: 'Bearer secret' },
        cookies: { session: 'secret' },
        data: '{"email":"jane@example.com"}',
        query_string: 'email=jane@example.com',
      },
      user: { id: 'u1', email: 'jane@example.com', ip_address: '1.2.3.4' },
      exception: { values: [{ type: 'Error', value: 'No user jane@example.com' }] },
      contexts: { nextjs: { request_path: '/r/abc123?x=1' } },
      breadcrumbs: [{ category: 'fetch', data: { url: '/api/x?y=1', method: 'GET' } }],
    };
    const out = scrubEvent(event);
    expect(out.request).toEqual({ method: 'POST', url: 'https://app.test/api/audits' });
    expect(out.user).toBeUndefined();
    expect(out.exception?.values?.[0]?.value).toBe('No user [email]');
    expect(out.contexts?.nextjs).toEqual({ request_path: '/r/[redacted]' });
    expect(out.breadcrumbs?.[0]?.data).toEqual({ url: '/api/x', method: 'GET' });
    expect(JSON.stringify(out)).not.toMatch(/secret|jane@|email=/);
  });
});

describe('scrubBreadcrumb', () => {
  it('drops console arguments and request/response data', () => {
    const crumb = scrubBreadcrumb({
      category: 'console',
      message: 'failed for jane@example.com',
      data: { arguments: [{ body: 'x' }], logger: 'console' },
    });
    expect(crumb).toEqual({
      category: 'console',
      message: 'failed for [email]',
      data: { logger: 'console' },
    });
    expect(
      scrubBreadcrumb({
        category: 'navigation',
        data: { from: '/r/tok123', to: '/login?next=/admin' },
      }).data,
    ).toEqual({ from: '/r/[redacted]', to: '/login' });
  });
});

describe('scrubSpan', () => {
  it('scrubs the name and URL attributes and drops headers, query and client address', () => {
    const span = scrubSpan({
      name: 'GET /r/tok123',
      attributes: {
        'url.full': 'https://app.test/r/tok123?utm=1',
        'url.query': 'utm=1',
        'http.request.header.cookie': 'secret',
        'client.address': '1.2.3.4',
        'http.route': '/r/[token]',
        'http.response.status_code': 200,
      },
    });
    expect(span).toEqual({
      name: 'GET /r/[redacted]',
      attributes: {
        'url.full': 'https://app.test/r/[redacted]',
        'http.route': '/r/[token]',
        'http.response.status_code': 200,
      },
    });
  });
});

describe('SENTRY_PRIVACY_OPTIONS', () => {
  it('turns off every kind of personal or request data collection', () => {
    expect(SENTRY_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
    expect(SENTRY_PRIVACY_OPTIONS.dataCollection).toBe(SENTRY_DATA_COLLECTION);
    expect(SENTRY_PRIVACY_OPTIONS.beforeSend).toBeTypeOf('function');
    expect(SENTRY_PRIVACY_OPTIONS.beforeBreadcrumb).toBeTypeOf('function');
    expect(SENTRY_PRIVACY_OPTIONS.beforeSendSpan).toBeTypeOf('function');
  });
});
