import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const landingDir = path.join(rootDir, 'landing-page');
const landingDistDir = path.join(landingDir, 'dist');
const outDir = path.join(rootDir, 'dist');
const appOutDir = path.join(outDir, 'app');

function run(command, options = {}) {
  console.log(`\n> ${command}`);
  execSync(command, {
    cwd: rootDir,
    stdio: 'inherit',
    ...options,
  });
}

// 1. Clean unified output directory
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// 2. Ensure landing-page dependencies are installed and build the landing page (root `/`)
const landingNodeModules = path.join(landingDir, 'node_modules');
if (!fs.existsSync(landingNodeModules) || process.env.CI === 'true' || process.env.RENDER === 'true') {
  run('npm --prefix landing-page install');
}
run('npm --prefix landing-page run build');

if (!fs.existsSync(path.join(landingDistDir, 'index.html'))) {
  throw new Error('Landing page build did not produce landing-page/dist/index.html');
}

// 3. Copy landing page build into dist/ (served at `/`)
fs.cpSync(landingDistDir, outDir, { recursive: true, force: true });

// 4. Export the Expo web app with baseUrl=/app into dist/app (served at `/app`)
run('npx expo export --platform web --output-dir dist/app', {
  env: {
    ...process.env,
    EXPO_WEB_BASE_URL: '/app',
    EXPO_NO_TELEMETRY: '1',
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

console.log('\nUnified web build complete:');
console.log('  /     -> dist/index.html (Pochette landing page)');
console.log('  /app  -> dist/app/index.html (Pochette web app)');
