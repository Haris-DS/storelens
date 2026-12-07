import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { chatTextResponse } = await import('@/lib/ai/respond');

describe('chatTextResponse', () => {
  it('streams the answer as text', async () => {
    const body = await chatTextResponse('Hello').text();
    expect(body).toContain('"type":"text-delta"');
    expect(body).toContain('"delta":"Hello"');
    expect(body).not.toContain('data-contactForm');
  });

  it('adds the contact form part when asked', async () => {
    const body = await chatTextResponse('Here is a form.', {
      contactForm: { need: 'Fix my product page' },
    }).text();
    expect(body).toContain('"type":"data-contactForm"');
    expect(body).toContain('"need":"Fix my product page"');
  });
});
