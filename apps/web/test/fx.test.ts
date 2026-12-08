import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { getUsdRates, usdRatesFor } = await import('../src/lib/fx');

const XML = `<Cube><Cube time='2026-12-07'><Cube currency='USD' rate='1.25'/><Cube currency='GBP' rate='0.80'/></Cube></Cube>`;

function mockFetch(impl: () => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('exchange rates (ADR-017)', () => {
  it('reads the ECB feed into units per US dollar, cached by Next.js', async () => {
    const fetch = mockFetch(async () => new Response(XML, { status: 200 }));
    const rates = await getUsdRates();
    expect(rates?.date).toBe('2026-12-07');
    expect(rates?.perUsd.GBP).toBeCloseTo(0.64, 10);
    const [url, init] = fetch.mock.calls[0] as unknown as [
      string,
      { next?: { revalidate?: number } },
    ];
    expect(url).toBe('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml');
    expect(init.next?.revalidate).toBe(21_600);
  });

  it('returns null when the feed fails, so amounts keep their own currency', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFetch(async () => new Response('busy', { status: 503 }));
    expect(await getUsdRates()).toBeNull();
    mockFetch(async () => new Response('<html>maintenance</html>', { status: 200 }));
    expect(await getUsdRates()).toBeNull();
    mockFetch(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await getUsdRates()).toBeNull();
  });

  it('fetches nothing when every amount is already in dollars or pegged to them', async () => {
    const fetch = mockFetch(async () => new Response(XML, { status: 200 }));
    expect(await usdRatesFor('USD', null, undefined, 'AED', 'SAR')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect((await usdRatesFor('USD', 'GBP'))?.perUsd.GBP).toBeCloseTo(0.64, 10);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
