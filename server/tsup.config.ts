import { defineConfig, type Options } from 'tsup';

const common: Options = {
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  sourcemap: true,
  // Standalone files, no shared chunks.
  splitting: false,
  // Shared contract is TypeScript source in the monorepo: bundle it in.
  noExternal: ['@pw/shared'],
};

export default defineConfig([
  // dist/index.js (the API) and dist/seed.js (production seed without tsx: `node dist/seed.js`).
  { ...common, entry: { index: 'src/index.ts', seed: 'prisma/seed.ts' }, clean: true },
  // dist/vercel.mjs: the API as a Vercel function, loaded by api/index.mjs at the repository root. .mjs so Node treats it
  // as an ES module even if Vercel's bundle leaves out server/package.json ("type": "module").
  { ...common, entry: { vercel: 'src/vercel.ts' }, outExtension: () => ({ js: '.mjs' }) },
]);
