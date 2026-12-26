// Builds what the package ships into an empty dist/ beside this file, from whatever folder it is run.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
await rm(dist, { recursive: true, force: true });

const shared = { absWorkingDir: root, bundle: true, minify: true, target: 'es2022' };
await build({ ...shared, entryPoints: ['src/script.ts'], format: 'iife', outfile: 'dist/perfect-dark.js' });
await build({ ...shared, entryPoints: ['src/index.ts'], format: 'esm', outfile: 'dist/perfect-dark.mjs' });

// Run through Node, because the command in node_modules/.bin is a different file on Windows.
const typescript = dirname(createRequire(import.meta.url).resolve('typescript/package.json'));
// tsc writes a declaration for every file it checks. Only the entry's is shipped.
const declarations = await mkdtemp(join(tmpdir(), 'perfect-dark-'));
// Named after the module, so that TypeScript finds it beside a copied file too.
const types = join(dist, 'perfect-dark.d.mts');
try {
  execFileSync(
    process.execPath,
    [
      join(typescript, 'bin/tsc'),
      ...['--project', root, '--rootDir', root, '--outDir', declarations],
      ...['--noEmit', 'false', '--declaration', '--emitDeclarationOnly'],
    ],
    { stdio: 'inherit' },
  );
  await copyFile(join(declarations, 'src/index.d.ts'), types);
} finally {
  await rm(declarations, { recursive: true, force: true });
}

// An import there would point at a file that isn't shipped.
if (/\bfrom\s*['"]|\bimport\s*\(/.test(await readFile(types, 'utf8'))) {
  throw new Error(`${types} must not import other files`);
}
