import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const landingDir = path.join(rootDir, 'landing-page');
const landingDistDir = path.join(landingDir, 'dist');
const cloudflare = process.argv.includes('--cloudflare');
const outDir = path.join(rootDir, cloudflare ? 'dist-cloudflare' : 'dist');
const appOutDir = path.join(outDir, 'app');

function run(command, options = {}) {
  console.log(`\n> ${command}`);
  execSync(command, {
    cwd: rootDir,
    stdio: 'inherit',
    ...options,
  });
}

if (cloudflare) {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (process.env.CF_PAGES === '1' && (!supabaseUrl || !supabaseKey)) {
    throw new Error('Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in the Pages build environment.');
  }
  if (supabaseKey && !supabaseKey.startsWith('sb_publishable_')) {
    let role;
    try {
      role = JSON.parse(Buffer.from(supabaseKey.split('.')[1], 'base64url').toString('utf8')).role;
    } catch {
      // Reject unknown key formats as well as backend keys.
    }
    if (role !== 'anon') throw new Error('The web build requires a Supabase publishable or legacy anon key.');
  }
  // Install from both lockfiles on the build host, including its optional
  // native bindings (Tailwind, Lightning CSS, esbuild, and Metro dependencies).
  run('npm ci --include=dev --include=optional');
  run('npm --prefix landing-page ci --include=dev --include=optional');
}

// Clean only the selected deployment output.
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// 2. Ensure landing-page dependencies are installed and build the landing page (root `/`)
const landingNodeModules = path.join(landingDir, 'node_modules');
if (!cloudflare && (!fs.existsSync(landingNodeModules) || process.env.CI === 'true' || process.env.RENDER === 'true')) {
  run('npm --prefix landing-page install');
}
run('npm --prefix landing-page run build', cloudflare ? {
  env: { ...process.env, VITE_APP_WEB_URL: '/app/' },
} : {});

if (!fs.existsSync(path.join(landingDistDir, 'index.html'))) {
  throw new Error('Landing page build did not produce landing-page/dist/index.html');
}

// 3. Copy landing page build into dist/ (served at `/`)
fs.cpSync(landingDistDir, outDir, { recursive: true, force: true });
if (fs.existsSync(appOutDir)) throw new Error('The landing build uses the reserved /app path.');

// 4. Export the Expo web app with baseUrl=/app into dist/app (served at `/app`)
run(`npx --no-install expo export --platform web --output-dir ${path.relative(rootDir, appOutDir).split(path.sep).join('/')}`, {
  env: {
    ...process.env,
    EXPO_WEB_BASE_URL: '/app',
    EXPO_NO_TELEMETRY: '1',
    POCHETTE_CLOUDFLARE_ASSETS: cloudflare ? '1' : '0',
  },
});

// 5. Sanity-check the unified output
const appIndexPath = path.join(appOutDir, 'index.html');
if (!fs.existsSync(appIndexPath)) {
  throw new Error('Expo web export did not produce dist/app/index.html');
}
const appIndexHtml = fs.readFileSync(appIndexPath, 'utf8');
if (!appIndexHtml.includes('/app/_expo/')) {
  throw new Error(
    'Expected dist/app/index.html to reference /app/_expo/ assets (EXPO_WEB_BASE_URL=/app was not applied).'
  );
}

if (cloudflare) {
  for (const name of ['_routes.json', '_headers', '_redirects', '404.html']) {
    fs.copyFileSync(path.join(rootDir, 'cloudflare', name), path.join(outDir, name), fs.constants.COPYFILE_EXCL);
  }
  const files = fs.readdirSync(outDir, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
  if (files.length > 20_000) throw new Error('Cloudflare Pages Free supports up to 20,000 files.');
  const fontUrls = new Set();
  for (const file of files) {
    const fullPath = path.join(file.parentPath, file.name);
    const relativePath = path.relative(outDir, fullPath);
    if (relativePath.split(path.sep).includes('node_modules')) {
      throw new Error(`Cloudflare Pages would omit the exported asset: ${relativePath}`);
    }
    if (fs.statSync(fullPath).size > 25 * 1024 ** 2) {
      throw new Error(`Exceeds Cloudflare Pages' 25 MiB asset limit: ${relativePath}`);
    }
    if (fullPath.startsWith(path.join(appOutDir, '_expo') + path.sep) && file.name.endsWith('.js')) {
      const bundle = fs.readFileSync(fullPath, 'utf8');
      if (bundle.includes('/app/assets/node_modules/')) {
        throw new Error(`Expo bundle references an asset path omitted by Cloudflare: ${relativePath}`);
      }
      for (const match of bundle.matchAll(/["'](\/app\/assets\/[^"'\s]+\.(?:ttf|otf|woff2?))["']/g)) fontUrls.add(match[1]);
    }
  }
  if (!fontUrls.size) throw new Error('No bundled Expo font URLs were found.');
  const fontHeaders = new Set(['00010000', '4f54544f', '74746366', '74727565', '774f4646', '774f4632']);
  for (const url of fontUrls) {
    const file = path.join(outDir, decodeURIComponent(url.slice(1)));
    if (!fs.existsSync(file) || !fontHeaders.has(fs.readFileSync(file).subarray(0, 4).toString('hex'))) {
      throw new Error(`Missing or invalid exported font: ${url}`);
    }
  }
  console.log(`Verified ${fontUrls.size} Expo font files in the Pages output.`);
}

console.log('\nUnified web build complete:');
console.log(`  /      -> ${path.basename(outDir)}/index.html`);
console.log(`  /app/  -> ${path.basename(outDir)}/app/index.html`);
