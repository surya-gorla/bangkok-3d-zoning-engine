/**
 * Layer 4–5 browser / visual / performance verification for the Bangkok
 * zoning & feasibility engine, run against the production `vite preview` build.
 *
 * Scope: spawns its own preview server on :4173, drives a real headless
 * Chromium via Playwright, and writes screenshots into `test-results/`.
 * No application source is touched.
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RESULTS_DIR = path.join(ROOT, 'test-results');
const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}`;
const IS_WINDOWS = process.platform === 'win32';

const checks = [];
function record(name, ok, detail) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function waitForHttp(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve();
        retry(new Error(`HTTP ${res.statusCode}`));
      });
      req.on('error', retry);
      req.setTimeout(2_000, () => req.destroy(new Error('request timeout')));
    };
    const retry = (error) => {
      if (Date.now() > deadline) return reject(error);
      setTimeout(attempt, 400);
    };
    attempt();
  });
}

function startPreview() {
  const command = IS_WINDOWS ? 'npx.cmd' : 'npx';
  const child = spawn(command, ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: IS_WINDOWS,
  });
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.on('exit', (code) => {
    if (code !== 0 && code !== null) output += `\n[preview exited with code ${code}]`;
  });
  return { child, getOutput: () => output };
}

function stopPreview(child) {
  if (!child || child.exitCode !== null) return;
  if (IS_WINDOWS) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

async function launchBrowser() {
  const args = [
    '--use-gl=angle',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ];
  // Prefer the system Chrome/Edge on Windows; fall back to Playwright Chromium.
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ headless: true, channel, args });
    } catch {
      /* try next channel */
    }
  }
  return chromium.launch({ headless: true, args });
}

/** Sidebar shows the bare id, viewport prefixes it with "evalId:". */
function normalizeEvalId(text) {
  return (text ?? '').replace(/^\s*evalId:\s*/i, '').trim();
}

async function readEvalIds(page) {
  const [sidebar, viewport] = await Promise.all([
    page.locator('[data-testid="sidebar-eval-id"]').innerText(),
    page.locator('[data-testid="viewport-eval-id"]').innerText(),
  ]);
  return { sidebar: normalizeEvalId(sidebar), viewport: normalizeEvalId(viewport), rawSidebar: sidebar, rawViewport: viewport };
}

async function assertAtomic(page, label) {
  const ids = await readEvalIds(page);
  assert(ids.sidebar.length > 0, `${label}: sidebar evalId is empty`);
  assert(ids.sidebar === ids.viewport, `${label}: evalId mismatch sidebar=${ids.sidebar} viewport=${ids.viewport}`);
  return ids.sidebar;
}

async function waitForEvalChange(page, previous, timeout = 20_000) {
  await page.waitForFunction(
    (prev) => {
      const read = (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '').replace(/^\s*evalId:\s*/i, '').trim();
      const a = read('sidebar-eval-id');
      return a.length > 0 && a !== prev && a === read('viewport-eval-id');
    },
    previous,
    { timeout },
  );
}

async function main() {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const preview = startPreview();
  let browser;
  const consoleErrors = [];
  const pageErrors = [];

  try {
    await waitForHttp(BASE_URL);
    console.log(`preview server ready at ${BASE_URL}`);

    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (message) => {
      if (message.type() === 'error') {
        const location = message.location();
        consoleErrors.push(`${message.text()}${location?.url ? ` @ ${location.url}` : ''}`);
      }
    });
    page.on('pageerror', (error) => pageErrors.push(String(error?.stack || error)));
    let navigationsAfterLoad = 0;
    let loaded = false;
    page.on('framenavigated', (frame) => {
      if (loaded && frame === page.mainFrame()) navigationsAfterLoad += 1;
    });

    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.maplibregl-canvas', { timeout: 30_000 });
    await page.waitForSelector('[data-map-ready="true"]', { timeout: 15_000 });
    await sleep(900);
    await page.waitForSelector('[data-testid="sidebar-eval-id"]', { timeout: 30_000 });
    await page.waitForSelector('[data-testid="viewport-eval-id"]', { timeout: 30_000 });
    await page.waitForSelector('[data-testid="concept-card-tower"]', { timeout: 30_000 });
    loaded = true;
    // Page-local marker used to prove the SPA never reloaded during the run.
    await page.evaluate(() => {
      window.__navCount = 1;
    });

    const webgl = await page.evaluate(() => {
      const canvas = document.querySelector('.maplibregl-canvas');
      if (!canvas) return { ok: false, reason: 'no canvas' };
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      return { ok: Boolean(gl), renderer: gl?.getParameter(gl.RENDERER) ?? null };
    });
    record('WebGL context available on MapLibre canvas', webgl.ok, webgl.renderer ?? webgl.reason);

    // ---------------------------------------------------------------- Check 1
    const defaultEval = await assertAtomic(page, 'default SW38 load');
    record('Default load: sidebar evalId === viewport evalId', true, defaultEval);

    const fitText = await page
      .locator('text=/\\d+ of \\d+ designs fit under stated inputs/')
      .first()
      .innerText();
    const fitMatch = fitText.match(/(\d+) of (\d+) designs fit/);
    const fittingCount = fitMatch ? Number(fitMatch[1]) : NaN;
    const totalConcepts = fitMatch ? Number(fitMatch[2]) : NaN;
    assert(Number.isFinite(fittingCount), `could not parse fitting counter from "${fitText}"`);
    record(
      `Default SW38 load: >= 2 designs fit (got ${fittingCount} of ${totalConcepts})`,
      fittingCount >= 2,
      fitText,
    );
    const shot1 = path.join(RESULTS_DIR, '01-sw38-default.png');
    await page.screenshot({ path: shot1 });
    record('Screenshot 01-sw38-default.png saved', fs.existsSync(shot1), shot1);

    // ---------------------------------------------------------------- Check 2
    for (const testId of ['concept-card-tower', 'concept-card-lowrise', 'concept-card-courtyard']) {
      const card = page.locator(`[data-testid="${testId}"]`);
      assert((await card.count()) === 1, `${testId} not found`);
      await card.click();
      await page.waitForFunction(
        (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true',
        testId,
        { timeout: 10_000 },
      );
      await assertAtomic(page, `after ${testId}`);
      const pressed = await card.getAttribute('aria-pressed');
      record(`Concept switch ${testId}: active state (no evalId required)`, pressed === 'true', pressed ?? 'no aria-pressed');
    }
    const navCount = await page.evaluate(() => window.__navCount);
    record(
      'Concept switches caused zero page reload (window.__navCount === 1)',
      navCount === 1 && navigationsAfterLoad === 0,
      `__navCount=${navCount}, navigations=${navigationsAfterLoad}`,
    );

    const ruleRow = page.locator('[data-testid^="rule-row-"]').first();
    assert((await ruleRow.count()) === 1, 'no rule rows found');
    const ruleTestId = await ruleRow.getAttribute('data-testid');
    await ruleRow.click();
    const drawer = page.locator('[data-testid="rule-provenance-drawer"]');
    await drawer.waitFor({ state: 'visible', timeout: 10_000 });
    const drawerText = await drawer.innerText();
    const hasThai = /[\u0E00-\u0E7F]/.test(drawerText);
    const gazetteHref = await drawer.locator('a[href]').last().getAttribute('href');
    record(
      `Rule provenance drawer (${ruleTestId}): Thai excerpt + Royal Gazette link`,
      hasThai && /^https?:\/\//.test(gazetteHref ?? ''),
      `thai=${hasThai}, href=${gazetteHref ?? 'none'}`,
    );
    await page.locator('[data-testid="rule-drawer-close"]').click();
    await drawer.waitFor({ state: 'detached', timeout: 5_000 });
    record('Rule provenance drawer closes', true);

    // ---------------------------------------------------------------- Check 3
    const prePresetEval = await assertAtomic(page, 'before preset switch');
    await page.locator('[data-testid="preset-select"]').selectOption('sukhumvit-12m-tower');
    await waitForEvalChange(page, prePresetEval);
    await page.waitForSelector('.maplibregl-canvas', { timeout: 30_000 });
    await page.waitForSelector('[data-map-ready="true"]', { timeout: 15_000 });
    await sleep(900);
    const presetEval = await assertAtomic(page, 'Sukhumvit 12 m preset');
    record('Sukhumvit 12 m preset: sidebar evalId === viewport evalId', true, presetEval);

    const towerCard = page.locator('[data-testid="concept-card-tower"]');
    await towerCard.waitFor({ state: 'visible', timeout: 20_000 });
    const towerFloors = await towerCard.evaluate((element) => {
      const text = element.textContent ?? '';
      const match = text.match(/(\d+)\s*·\s*[\d.]+\s*m/i) ?? text.match(/Floors\s*(\d+)/i);
      return match ? Number(match[1]) : NaN;
    });
    record(
      `Sukhumvit 12 m preset: Tower card floors >= 10 (got ${towerFloors})`,
      Number.isFinite(towerFloors) && towerFloors >= 10,
    );
    const shot2 = path.join(RESULTS_DIR, '02-sukhumvit-12m-tower.png');
    await page.locator('[data-testid="concept-card-tower"]').click();
    await sleep(400);
    await page.screenshot({ path: shot2 });
    record('Screenshot 02-sukhumvit-12m-tower.png saved', fs.existsSync(shot2), shot2);

    // ---------------------------------------------------------------- Check 4
    // Expand collapsible Site & Road Assumptions section if collapsed
    const sliderVisible = await page.locator('[data-testid="road-width-slider"]').isVisible().catch(() => false);
    if (!sliderVisible) {
      await page.locator('button:has-text("Site & Road Assumptions"), button:has-text("Site & road")').first().click();
      await page.waitForSelector('[data-testid="road-width-slider"]', { state: 'visible', timeout: 5_000 });
    }
    const verifiedToggleCount = await page.locator('[data-testid="row-verified-toggle"]').count();
    record(
      'Misleading ROW primary-source verified toggle removed (honest assumption-only edits)',
      verifiedToggleCount === 0,
      `count=${verifiedToggleCount}`,
    );
    const evalBeforeRoad = await assertAtomic(page, 'before live road-width change');
    const widthPill = page.locator('[data-testid="road-width-pill-18"]');
    await widthPill.click();
    await waitForEvalChange(page, evalBeforeRoad);
    const evalAfterRoad = await assertAtomic(page, 'after live road-width change');
    record('Road-width scrub updates evalId atomically', evalAfterRoad !== evalBeforeRoad, evalAfterRoad);

    const readLiveNumbers = () =>
      page.evaluate(() => {
        const sidebar = document.querySelector('[data-testid="sidebar-eval-id"]')?.textContent ?? '';
        const text = document.body.innerText;
        const sellable = text.match(/Est\. sellable \/ leasable\s*\n?([^\n]+)/)?.[1]?.trim() ?? '';
        return { sidebar: sidebar.trim(), sellable };
      });
    const beforeType = await readLiveNumbers();
    await page.locator('[data-testid="building-type-apartment"]').click();
    await waitForEvalChange(page, evalAfterRoad);
    const apartment = await readLiveNumbers();
    await assertAtomic(page, 'after apartment switch');
    await page.locator('[data-testid="building-type-condo"]').click();
    await waitForEvalChange(page, normalizeEvalId(apartment.sidebar));
    const condo = await readLiveNumbers();
    await assertAtomic(page, 'after condo switch');
    record(
      'Building type apartment ↔ condo updates displayed numbers live',
      beforeType.sidebar !== apartment.sidebar && apartment.sidebar !== condo.sidebar,
      `${beforeType.sellable || '?'} → ${apartment.sellable || '?'} → ${condo.sellable || '?'}`,
    );

    // ---------------------------------------------------------------- Check 5
    const measureAction = async (testId) =>
      page.evaluate(async (id) => {
        const read = (elementId) =>
          (document.querySelector(`[data-testid="${elementId}"]`)?.textContent ?? '').replace(/^\s*evalId:\s*/i, '').trim();
        const element = document.querySelector(`[data-testid="${id}"]`);
        if (!element) throw new Error(`missing ${id}`);
        const before = read('sidebar-eval-id');
        const started = performance.now();
        element.click();
        await new Promise((resolve, reject) => {
          const deadline = performance.now() + 5_000;
          const tick = () => {
            const sidebar = read('sidebar-eval-id');
            if (sidebar !== before && sidebar === read('viewport-eval-id')) return resolve();
            if (performance.now() > deadline) return reject(new Error(`timeout waiting for evalId after ${id}`));
            requestAnimationFrame(tick);
          };
          tick();
        });
        return performance.now() - started;
      }, testId);

    // Concept selection changes only the active card, not the compiled snapshot
    // (and therefore not evalId), so the benchmark uses state updates that do
    // recompile: road-width scrubs and building-type switches.
    const actions = [
      'road-width-pill-6',
      'building-type-apartment',
      'road-width-pill-10',
      'building-type-condo',
      'road-width-pill-18',
      'building-type-apartment',
      'road-width-pill-20',
      'building-type-condo',
      'road-width-pill-6-5',
      'building-type-apartment',
    ];
    const latencies = [];
    for (const action of actions) latencies.push(await measureAction(action));
    await assertAtomic(page, 'after latency benchmark');
    const sorted = [...latencies].sort((a, b) => a - b);
    const percentile = (p) => sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
    const p50 = percentile(50);
    const p95 = percentile(95);
    record(
      `Input latency p95 < 100 ms (p50=${p50.toFixed(1)} ms, p95=${p95.toFixed(1)} ms, n=${latencies.length})`,
      p95 < 100,
      latencies.map((value) => value.toFixed(1)).join(', '),
    );

    record('Zero uncaught pageerrors', pageErrors.length === 0, `${pageErrors.length}`);
    const onlyFavicon404 = consoleErrors.every((text) => text.includes('/favicon.ico'));
    record(
      'Zero application console errors (favicon 404 tolerated)',
      onlyFavicon404,
      `${consoleErrors.length} console error(s)${onlyFavicon404 && consoleErrors.length ? ' (all /favicon.ico 404)' : ''}`,
    );

    console.log('\n--- summary ---');
    console.log(`checks: ${checks.filter((c) => c.ok).length}/${checks.length} passed`);
    console.log(`console errors: ${consoleErrors.length}`);    console.log(`page errors: ${pageErrors.length}`);
    console.log(`latency p50: ${p50.toFixed(1)} ms, p95: ${p95.toFixed(1)} ms`);
    console.log(`screenshots: ${shot1}; ${shot2}`);
    if (consoleErrors.length) console.log('console error texts:', JSON.stringify(consoleErrors, null, 2));
    if (pageErrors.length) console.log('page error texts:', JSON.stringify(pageErrors, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    stopPreview(preview.child);
    await sleep(300);
  }

  const failed = checks.filter((check) => !check.ok);
  if (failed.length > 0) {
    console.error(`\n${failed.length} check(s) failed: ${failed.map((f) => f.name).join('; ')}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('verify-browser fatal:', error?.stack || error);
  process.exitCode = 1;
});
