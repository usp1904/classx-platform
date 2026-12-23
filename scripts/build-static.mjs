import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { subjects } from '../server/lib/data.js';
import { getLearningAids } from '../server/lib/learning-aids.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2] || 'all';

async function buildTarget(name, base, outRelative) {
  console.log(`\n=== Building for ${name} (base: ${base}, outDir: ${outRelative}) ===`);
  const outDir = path.resolve(root, outRelative);
  
  process.env.BUILD_TARGET = name;
  process.env.VITE_BASE = base;
  process.env.BUILD_OUT_DIR = outRelative;
  process.env.VITE_STATIC_MOCK = 'true';

  await build({
    configFile: path.resolve(root, 'web', 'vite.config.ts'),
    base,
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: false,
    },
  });

  const indexHtml = path.join(outDir, 'index.html');
  const fourOhFour = path.join(outDir, '404.html');

  if (fs.existsSync(indexHtml)) {
    // Copy index.html -> 404.html for SPA fallback
    fs.copyFileSync(indexHtml, fourOhFour);
    console.log(`✓ Created SPA fallback: ${fourOhFour}`);
  }

  if (name === 'gh-pages') {
    // GitHub Pages requires .nojekyll to prevent Jekyll from skipping underscore assets
    const nojekyll = path.join(outDir, '.nojekyll');
    fs.writeFileSync(nojekyll, '');
    console.log(`✓ Created GitHub Pages bypass flag: ${nojekyll}`);
  }

  if (name === 'cloudflare') {
    // Cloudflare Pages requires _redirects for SPA routing
    const redirects = path.join(outDir, '_redirects');
    fs.writeFileSync(redirects, '/*    /index.html   200\n');
    console.log(`✓ Created Cloudflare SPA redirects: ${redirects}`);

    const headers = path.join(outDir, '_headers');
    const headersContent = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
`;
    fs.writeFileSync(headers, headersContent);
    console.log(`✓ Created Cloudflare security headers: ${headers}`);
  }

  console.log(`✓ ${name} build complete in ${outRelative}`);
}

// Static/mock mode has no API server, so pre-render the real 30-aid payload
// per chapter (server/lib/learning-aids.js) into gitignored JSON that
// mockApi glob-loads. Without this the static site served a stub catalog.
function generateLearningAids() {
  const outRoot = path.resolve(root, 'server/data/learning-aids');
  let count = 0;
  for (const subject of subjects) {
    for (const chapter of subject.chapters) {
      try {
        const { aidsWithContent: _derived, ...payload } = getLearningAids(subject.id, chapter.id);
        const dir = path.join(outRoot, subject.id);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${chapter.id}.json`), JSON.stringify(payload));
        count += 1;
      } catch (err) {
        console.warn(`learning-aids generation skipped ${subject.id}/${chapter.id}: ${err.message}`);
      }
    }
  }
  console.log(`✓ Generated learning-aids payloads for ${count} chapters`);
}

async function run() {
  generateLearningAids();
  if (target === 'gh-pages' || target === 'all') {
    await buildTarget('gh-pages', '/classx-platform/', 'dist/gh-pages');
  }
  if (target === 'cloudflare' || target === 'all') {
    await buildTarget('cloudflare', '/', 'dist/cloudflare');
  }
}

run().catch((err) => {
  console.error('[build-static] failed:', err);
  process.exit(1);
});
