// Run only in a private staging directory. No Docker, existing app, or real token.
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { startFixture } from './fixture.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const npm = process.env.npm_execpath;
if (!npm) throw Error('Use npm run --prefix e2e test.');
if (process.env.LEDGERLY_BASELINE_AUDIT === '1' && (!process.stdin.isTTY || process.env.LEDGERLY_RELEASE_SCREENSHOTS === '1' || process.argv.length > 2)) {
  throw Error('Baseline audit requires an interactive terminal and the unfiltered normal E2E run.');
}
const stage = await mkdtemp(join(tmpdir(), 'ledgerly-e2e-'));
const children = new Set();
let fixture;
let live;
let shuttingDown = false;
const launch = (args, cwd, env) => {
  const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  children.add(child);
  child.once('close', () => children.delete(child));
  return child;
};
function wait(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const ended = wait(child);
  child.kill();
  await ended;
}
async function cleanup() {
  if (shuttingDown) return;
  shuttingDown = true;
  await Promise.allSettled([...children].map(stop));
  if (fixture) await fixture.close();
  await rm(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void cleanup().finally(() => process.exit(130)); });
async function port() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const p = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return p;
}
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', LEDGERLY_STANDALONE: '0', FIREFLY_TOKEN: '', DATA_IMPORTER_URL: '', DEMO_TRANSACTION_STRESS: '0' };
delete env.NODE_ENV;
const nextBin = join(stage, 'node_modules', 'next', 'dist', 'bin', 'next');
let livePort, demoPort, liveOrigin, demoOrigin, liveEnv;
async function startApp(p, settings, mode) {
  const child = launch([nextBin, 'start', '--hostname', '127.0.0.1', '--port', String(p)], stage, settings);
  let failed = false;
  child.once('error', () => { failed = true; });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline && !failed && child.exitCode === null && child.signalCode === null) {
    try {
      const r = await fetch(`http://127.0.0.1:${p}/`, { redirect: 'manual', signal: AbortSignal.timeout(1500) });
      // Verify that the process serves the expected mode, not an unrelated listener.
      if (mode === 'live' ? r.status === 200 && (await r.text()).includes(fixture.url) : r.status === 307 && new URL(r.headers.get('location'), `http://127.0.0.1:${p}`).pathname === '/dashboard') {
        await new Promise(resolve => setTimeout(resolve, 250));
        if (!failed && child.exitCode === null && child.signalCode === null) return child;
      }
    } catch { /* Wait for the owned process to be ready. */ }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  await stop(child);
  throw Error(`Isolated ${mode} server did not become ready.`);
}
try {
  fixture = await startFixture(async () => { await stop(live); live = await startApp(livePort, liveEnv, 'live'); });
  livePort = await port();
  do { demoPort = await port(); } while (demoPort === livePort);
  liveOrigin = `http://127.0.0.1:${livePort}`;
  demoOrigin = `http://127.0.0.1:${demoPort}`;
  liveEnv = { ...env, DEMO: '0', LEDGERLY_ORIGIN: liveOrigin, FIREFLY_URL: fixture.url, FIREFLY_PUBLIC_URL: fixture.url, LEDGERLY_SESSION_SECRET: randomBytes(32).toString('hex') };
  const demoEnv = { ...liveEnv, DEMO: '1', LEDGERLY_ORIGIN: demoOrigin };
  // Only known source and test inputs; reject symlinks and private/generated paths.
  const exclude = /^(?:\.env.*|\.git|\.npmrc|node_modules|\.next|db_data|uploads|next_cache|local-volumes|backups|seed\.mjs)$/i;
  const inputs = ['app','components','lib','mocks','tests','scripts/check-user-copy.mjs','scripts/provision-reconciliation-store.mjs','package.json','package-lock.json','next.config.ts','tsconfig.json','postcss.config.mjs','proxy.ts','eslint.config.mjs','vitest.config.mts','e2e/fixture.mjs','e2e/fixture.test.mjs','e2e/run.mjs','e2e/playwright.config.mjs','e2e/ledgerly.spec.mjs'];
  const { lstat } = await import('node:fs/promises');
  for (const name of inputs) await cp(join(root, name), join(stage, name), { recursive: true, filter: async src => !exclude.test(basename(src)) && !(await lstat(src)).isSymbolicLink() && !/\.(?:pem|key|sql|dump|sqlite\w*|log|zip|tsbuildinfo)$/i.test(src) });
  const run = (args, cwd = stage, settings = liveEnv) => wait(launch(args, cwd, settings));
  console.log('\nInstalling locked application dependencies in isolated directory.');
  if (await run([npm, '--prefix', stage, 'ci']) !== 0) throw Error('Application npm ci failed. Checks and browser tests not run.');
  const results = {};
  for (const task of ['typecheck','lint','test','build']) {
    console.log(`\n=== npm run ${task} ===`);
    results[task] = await run([npm, '--prefix', stage, 'run', task]);
  }
  console.log('Application check exit codes:', JSON.stringify(results));
  if (results.build !== 0) throw Error('Production build failed. Browser tests not run.');
  live = await startApp(livePort, liveEnv, 'live');
  await startApp(demoPort, demoEnv, 'demo');
  const testEnv = { ...env, E2E_LIVE: liveOrigin, E2E_DEMO: demoOrigin, E2E_FIXTURE: fixture.url, E2E_CONTROL: fixture.control, E2E_TOKEN: fixture.token };
  const code = await run([join(here, 'node_modules', '@playwright', 'test', 'cli.js'), 'test', ...process.argv.slice(2)], here, testEnv);
  if (code || Object.values(results).some(x => x !== 0)) {
    process.exitCode = 1;
  } else if (process.env.LEDGERLY_BASELINE_AUDIT === '1') {
    // Opt-in only; preserve the default automated runner's non-interactive behavior.
    const { createInterface } = await import('node:readline/promises');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      console.log('\n=== M0.4 isolated production demo audit ===');
      console.log(`Open in a separate Chrome Incognito window: ${demoOrigin}/dashboard`);
      console.log('Use only this demo URL. No Firefly login or token is needed.');
      console.log('Record desktop/mobile Lighthouse performance and accessibility, plus visual checks.');
      await rl.question('Keep this terminal open; press Enter after saving your audit results. ');
    } finally {
      rl.close();
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'E2E harness failed.');
  process.exitCode = 1;
} finally { await cleanup(); }
