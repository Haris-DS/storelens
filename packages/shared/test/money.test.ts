import { describe, expect, it } from 'vitest';
import {
  conversionNote,
  currencyFormatOptions,
  formatMoney,
  needsUsdRates,
  parseEcbRates,
  toUsd,
  unitsPerUsd,
  type UsdRates,
} from '../src/index';

/** Same shape as the ECB's eurofxref-daily.xml (synthetic rates). */
const ECB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
  <gesmes:subject>Reference rates</gesmes:subject>
  <Cube>
    <Cube time='2026-12-07'>
      <Cube currency='USD' rate='1.25'/>
      <Cube currency='GBP' rate='0.80'/>
      <Cube currency='JPY' rate='175.00'/>
      <Cube currency='INR' rate='100.0'/>
    </Cube>
  </Cube>
</gesmes:Envelope>`;

const rates = parseEcbRates(ECB_XML) as UsdRates;
const NO_FOREIGN_SIGN = /[£€¥₹]/u;

describe('parseEcbRates', () => {
  it('turns rates per euro into units per US dollar', () => {
    expect(rates.date).toBe('2026-12-07');
    expect(rates.perUsd.USD).toBe(1);
    expect(rates.perUsd.EUR).toBeCloseTo(0.8, 10); // 1 / 1.25
    expect(rates.perUsd.GBP).toBeCloseTo(0.64, 10); // 0.80 / 1.25
    expect(rates.perUsd.JPY).toBeCloseTo(140, 10);
  });

  it('returns null without a date or a US-dollar rate', () => {
    expect(parseEcbRates(ECB_XML.replace("time='2026-12-07'", ''))).toBeNull();
    expect(parseEcbRates(ECB_XML.replace("<Cube currency='USD' rate='1.25'/>", ''))).toBeNull();
    expect(parseEcbRates('<html>Service unavailable</html>')).toBeNull();
  });

  it('skips malformed rates instead of dividing by them', () => {
    const parsed = parseEcbRates(ECB_XML.replace("rate='175.00'", "rate='0'"));
    expect(parsed?.perUsd.JPY).toBeUndefined();
    expect(parsed?.perUsd.GBP).toBeCloseTo(0.64, 10);
  });
});

describe('conversion to US dollars', () => {
  it('converts with the daily rate, the official pegs, or not at all', () => {
    expect(toUsd(64, 'GBP', rates)).toBeCloseTo(100, 10);
    expect(toUsd(64, 'gbp', rates)).toBeCloseTo(100, 10);
    expect(toUsd(100, 'USD', null)).toBe(100);
    // Pegged to the dollar: no feed needed.
    expect(toUsd(367.25, 'AED', null)).toBeCloseTo(100, 10);
    expect(toUsd(375, 'SAR', null)).toBeCloseTo(100, 10);
    // No published rate, or no rates at all: never a guess.
    expect(toUsd(5000, 'PKR', rates)).toBeNull();
    expect(toUsd(64, 'GBP', null)).toBeNull();
    expect(unitsPerUsd('XYZ', rates)).toBeNull();
  });

  it('only asks for the daily rates when a currency needs them', () => {
    expect(needsUsdRates('USD')).toBe(false);
    expect(needsUsdRates(null)).toBe(false);
    expect(needsUsdRates('AED')).toBe(false);
    expect(needsUsdRates('GBP')).toBe(true);
    expect(needsUsdRates('pkr')).toBe(true);
  });
});

describe('formatMoney', () => {
  it('prints dollars with "$" and anything unconverted with its ISO code, never its sign', () => {
    expect(formatMoney(1234.56, 'USD')).toBe('$1,234.56');
    expect(formatMoney(1234, 'USD', { compact: true })).toBe('$1.2K');
    expect(formatMoney(89_490, 'USD', { maximumFractionDigits: 0 })).toBe('$89,490');
    for (const currency of ['GBP', 'EUR', 'JPY', 'INR']) {
      const text = formatMoney(61.04, currency);
      expect(text).toMatch(new RegExp(`^${currency}\\s`, 'u'));
      expect(text).not.toMatch(NO_FOREIGN_SIGN);
    }
    expect(currencyFormatOptions('gbp')).toMatchObject({
      currency: 'GBP',
      currencyDisplay: 'code',
    });
  });

  it('falls back to the number and the code for an unknown currency', () => {
    expect(formatMoney(10, 'NOTACODE')).toBe('10.00 NOTACODE');
  });
});

describe('conversionNote', () => {
  it('names the original currency and where the rate came from', () => {
    expect(conversionNote('GBP', rates)).toBe(
      '≈ converted from GBP at the European Central Bank reference rate of Dec 7, 2026',
    );
    expect(conversionNote('AED', null)).toBe(
      '≈ converted from AED at the official fixed rate of 3.6725 AED per US dollar',
    );
  });

  it('is empty when nothing was converted', () => {
    expect(conversionNote('USD', rates)).toBe('');
    expect(conversionNote('PKR', rates)).toBe('');
    expect(conversionNote('GBP', null)).toBe('');
  });
});
