// Bundles the Express app into one plain CommonJS file, dist/app.js, for Vercel.
//
// Why: Vercel runs the API from the build's dist/ folder and starts from app.js. The first deployment ran the compiled
// ES-module files from there, but the packaged function did not carry the package's "type": "module", so Node read them
// as CommonJS and stopped at the first `import`. A single CommonJS file has no such dependency: it holds every package
// it uses and nothing has to be resolved when a function starts.
//
// Run by `npm run build` after tsc (which type-checks and writes the files `npm start` uses to build/). dist/ is
// emptied first so nothing else is left in it. It is git-ignored.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
// The package above says "type": "module", which would make Node read the bundle's `.js` file as an ES module and fail
// on `module.exports`. This marker beside it says the opposite for this folder (and it is what Vercel reads if it
// copies the folder as it is). The bundle is then CommonJS wherever it is run from.
writeFileSync('dist/package.json', JSON.stringify({ type: 'commonjs' }) + '\n');

await build({
  entryPoints: ['src/serverless.ts'],
  outfile: 'dist/app.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  // pg looks for its optional native driver inside a try/catch; leaving it out makes it use the plain JavaScript one.
  external: ['pg-native'],
  // The app is the entry's default export, and Vercel's Node runtime wants the function itself.
  footer: { js: 'module.exports = module.exports.default;' },
  logLevel: 'info',
});
