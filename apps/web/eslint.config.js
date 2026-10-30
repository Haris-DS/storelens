import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import root from '../../eslint.config.js';

const config = [
  ...root,
  ...nextVitals,
  ...nextTs,
  {
    ignores: ['.next/**', 'next-env.d.ts'],
  },
  {
    settings: { next: { rootDir: 'apps/web/' } },
  },
];

export default config;
