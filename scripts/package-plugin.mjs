import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const packageDir = 'dist/plugin';
const bundleDir = `${packageDir}/bundle`;

await rm(packageDir, { recursive: true, force: true });
await mkdir(packageDir, { recursive: true });
await cp('dist/web', bundleDir, { recursive: true });
await cp('orca-plugin.json', `${packageDir}/orca-plugin.json`);
await build({
  entryPoints: ['src/plugin/worker.ts'],
  outfile: `${bundleDir}/worker.mjs`,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  bundle: true,
  minify: true,
});

const licenses = {
  vue: 'LICENSE',
  'highlight.js': 'LICENSE',
  'lucide-vue-next': 'LICENSE',
  'markdown-it': 'LICENSE',
  argparse: 'LICENSE',
  entities: 'LICENSE',
  'linkify-it': 'LICENSE',
  mdurl: 'LICENSE',
  'punycode.js': 'LICENSE-MIT.txt',
  'uc.micro': 'LICENSE.txt',
};
const notices = await Promise.all(Object.entries(licenses).map(async ([name, file]) =>
  name + '\n\n' + await readFile(`node_modules/${name}/${file}`, 'utf8')));
await writeFile(`${bundleDir}/THIRD-PARTY-NOTICES.txt`, notices.join('\n\n'));

if (process.argv.includes('--git')) {
  await rm('bundle', { recursive: true, force: true });
  await cp(bundleDir, 'bundle', { recursive: true });
}
