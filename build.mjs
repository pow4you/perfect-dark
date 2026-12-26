// Builds what the package ships into an empty dist/.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

await rm('dist', { recursive: true, force: true });

const shared = { bundle: true, minify: true, target: 'es2022' };
await build({ ...shared, entryPoints: ['src/script.ts'], format: 'iife', outfile: 'dist/perfect-dark.js' });
await build({ ...shared, entryPoints: ['src/index.ts'], format: 'esm', outfile: 'dist/perfect-dark.mjs' });

// tsc writes a declaration for every file it checks. Only the entry's is shipped.
const declarations = await mkdtemp(join(tmpdir(), 'perfect-dark-'));
try {
  execFileSync(
    'node_modules/.bin/tsc',
    ['--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--rootDir', '.', '--outDir', declarations],
    { stdio: 'inherit' },
  );
  await copyFile(join(declarations, 'src/index.d.ts'), 'dist/index.d.ts');
} finally {
  await rm(declarations, { recursive: true, force: true });
}

// An import there would point at a file that isn't shipped.
if (/\bfrom\s*['"]|\bimport\s*\(/.test(await readFile('dist/index.d.ts', 'utf8'))) {
  throw new Error('dist/index.d.ts must not import other files');
}
