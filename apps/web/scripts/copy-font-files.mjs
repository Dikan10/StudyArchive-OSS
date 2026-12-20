// Copies the four font files the site uses from node_modules into src/app/fonts, where next/font/local reads them.
// next/font preloads the ones needed at the top of every page and makes the stand-in system font match the real
// font's size, so the page does not jump when the real font arrives. Runs before `dev` and `build`.
// The output folder is generated and git-ignored; the fonts come from the @fontsource packages.
import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app', 'fonts');
mkdirSync(out, { recursive: true });

const fonts = [
  ['@fontsource-variable/orbitron', 'orbitron-latin-wght-normal.woff2'],
  ['@fontsource/rubik-distressed', 'rubik-distressed-latin-400-normal.woff2'],
  ['@fontsource/anton', 'anton-latin-400-normal.woff2'],
  ['@fontsource/chango', 'chango-latin-400-normal.woff2'],
];
for (const [pkg, file] of fonts) {
  const dir = dirname(require.resolve(`${pkg}/package.json`));
  cpSync(join(dir, 'files', file), join(out, file));
}
console.log('fonts copied to src/app/fonts');
