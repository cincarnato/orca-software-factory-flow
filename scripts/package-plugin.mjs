import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

await rm('dist/plugin', { recursive: true, force: true });
await mkdir('dist/plugin', { recursive: true });
await cp('dist/web', 'dist/plugin', { recursive: true });
await cp('packages/plugin/orca-plugin.json', 'dist/plugin/orca-plugin.json');
await build({
  entryPoints: ['src/plugin/worker.ts'],
  outfile: 'dist/plugin/worker.mjs',
  platform: 'node',
  target: 'node22',
  format: 'esm',
  bundle: true,
  minify: true,
});

const licenses = {
  vue: 'LICENSE',
  'lucide-vue-next': 'LICENSE',
  'markdown-it': 'LICENSE',
  argparse: 'LICENSE',
  entities: 'LICENSE',
  'linkify-it': 'LICENSE',
  mdurl: 'LICENSE',
  'punycode.js': 'LICENSE-MIT.txt',
  'uc.micro': 'LICENSE.txt',
  zod: 'LICENSE',
};
const notices = await Promise.all(Object.entries(licenses).map(async ([name, file]) =>
  name + '\n\n' + await readFile(`node_modules/${name}/${file}`, 'utf8')));
await writeFile('dist/plugin/THIRD-PARTY-NOTICES.txt', notices.join('\n\n'));
