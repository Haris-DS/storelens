'use client';

import { createElement, useEffect, useState, type ComponentType } from 'react';

/**
 * A client component whose code is fetched with `import()` the first time it renders, or earlier
 * through `preload` (issue #64).
 *
 * This replaces next/dynamic on purpose. next/dynamic (React.lazy + Suspense) suspends on the first
 * render even when the module has already been preloaded, and React then holds the reveal of the
 * suspended content for up to 300 ms (its Suspense fallback throttle). Measured locally: the chat
 * panel appeared ~300 ms after the click although its chunk had finished loading before it. Here the
 * loaded component is kept in module state, so once its code is in it renders in the same frame,
 * and until then `Fallback` renders in its place.
 *
 * Render it only after hydration (for example behind state set by a click or an effect): the server
 * always renders `Fallback`, and the client renders the real component once it is loaded.
 */
export function lazyComponent<P extends object>(
  load: () => Promise<ComponentType<P>>,
  Fallback: ComponentType<P>,
): { Component: ComponentType<P>; preload: () => Promise<ComponentType<P>> } {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = (): Promise<ComponentType<P>> =>
    (pending ??= load().then((component) => (loaded = component)));

  function Component(props: P) {
    // Wrapped in an object: a function given to useState would be called as an initializer.
    const [state, setState] = useState<{ component: ComponentType<P> } | null>(() =>
      loaded ? { component: loaded } : null,
    );
    useEffect(() => {
      if (state) return;
      let live = true;
      void preload().then((component) => {
        if (live) setState({ component });
      });
      return () => {
        live = false;
      };
    }, [state]);
    return createElement(state?.component ?? Fallback, props);
  }

  return { Component, preload };
}
