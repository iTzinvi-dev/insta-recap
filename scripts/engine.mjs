// Builds the engine two ways:
//  - dist/agent/insta-recap.mjs: one self-contained file an agent can download and run with Node
//    (served at http://localhost:5180/agent/insta-recap.mjs)
//  - npm/: the `insta-recap` package — insta-recap.mjs (the CLI and `insta-recap mcp`) and index.mjs
//    (the library), sharing their code in npm/lib/
import { build } from 'esbuild';
import { readFileSync, copyFileSync, chmodSync, rmSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('npm/package.json', 'utf8'));
const common = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  minify: true,
  legalComments: 'none',
  // linkedom pulls in canvas only if it's installed; the engine never draws
  external: ['canvas'],
  define: { 'import.meta.env.DEV': 'false', __VERSION__: JSON.stringify(version) },
};
const banner = (shebang) => ({
  js: `${shebang ? '#!/usr/bin/env node\n' : ''}// Insta Recap engine ${version} (MIT) · http://localhost:5180/ · https://github.com/iTzinvi-dev/insta-recap\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);`,
});

await build({ ...common, entryPoints: ['engine/cli.js'], outfile: 'dist/agent/insta-recap.mjs', banner: banner(true) });

rmSync('npm/lib', { recursive: true, force: true });
await build({
  ...common,
  entryPoints: { 'insta-recap': 'engine/cli.js', index: 'engine/index.js' },
  outdir: 'npm',
  outExtension: { '.js': '.mjs' },
  splitting: true,
  chunkNames: 'lib/[name]-[hash]',
  banner: banner(false),
});
// the CLI needs its shebang first; the shared banner can't carry it for only one entry
const cli = readFileSync('npm/insta-recap.mjs', 'utf8');
await import('node:fs').then((fs) => fs.writeFileSync('npm/insta-recap.mjs', `#!/usr/bin/env node\n${cli}`));
chmodSync('npm/insta-recap.mjs', 0o755);
copyFileSync('LICENSE', 'npm/LICENSE');
console.log(`engine ${version} → dist/agent/insta-recap.mjs, npm/ (insta-recap.mjs, index.mjs, lib/)`);
