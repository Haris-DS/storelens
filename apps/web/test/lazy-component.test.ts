import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { lazyComponent } from '../src/components/lazy-component';

// The loader behind the on-demand chat panel and landing charts (issue #64).
const Fallback = () => createElement('p', null, 'loading');
const Real = ({ name }: { name: string }) => createElement('p', null, `hello ${name}`);

describe('lazyComponent', () => {
  it('renders the fallback until the code is loaded, and the server render loads nothing', () => {
    const load = vi.fn(() => Promise.resolve(Real));
    const { Component } = lazyComponent(load, Fallback);
    expect(renderToStaticMarkup(createElement(Component, { name: 'Ada' }))).toBe('<p>loading</p>');
    expect(load).not.toHaveBeenCalled();
  });

  it('renders the component in its first render once preloaded, without the loading state', async () => {
    const load = vi.fn(() => Promise.resolve(Real));
    const { Component, preload } = lazyComponent(load, Fallback);
    await Promise.all([preload(), preload()]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(renderToStaticMarkup(createElement(Component, { name: 'Ada' }))).toBe(
      '<p>hello Ada</p>',
    );
  });
});
