import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const MAC_CHROME_PATH =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function assertBuildArtifacts() {
  const indexHtml = path.join(DIST_DIR, 'index.html');
  const valleySprite = path.join(DIST_DIR, 'sprites', 'village-valley.webp');
  assert.ok(fs.existsSync(indexHtml), `Missing build artifact: ${indexHtml}`);
  assert.ok(fs.existsSync(valleySprite), `Missing sprite artifact: ${valleySprite}`);
}

async function getAvailablePort(preferred = 4173) {
  const tryPort = (port) =>
    new Promise((resolve) => {
      const srv = net.createServer();
      srv.unref();
      srv.on('error', () => resolve(null));
      srv.listen(port, '127.0.0.1', () => {
        const addr = srv.address();
        const chosen = typeof addr === 'object' && addr ? addr.port : port;
        srv.close(() => resolve(chosen));
      });
    });

  const first = await tryPort(preferred);
  if (first !== null) return first;
  const fallback = await tryPort(0);
  if (fallback === null) throw new Error('Unable to allocate free preview port.');
  return fallback;
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Preview server did not become ready within ${timeoutMs}ms at ${url}`);
}

async function assertNoEmDashes(page, contextLabel) {
  const text = await page.evaluate(() => document.body.innerText || '');
  const match = text.match(/[\u2014\u2013]/);
  assert.equal(
    match,
    null,
    `Found forbidden em-dash/en-dash "${match?.[0]}" in UI text during ${contextLabel}`
  );
}

async function assertNoHorizontalOverflow(page, contextLabel) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `Horizontal overflow in ${contextLabel}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  );
}

const REPLAY_CANVAS = 'canvas[aria-label="Auto-Battler Battle Replay Canvas"]';
const THEATER_DIALOG = 'div[role="dialog"][aria-label="Battle Replay Theater"]';
const SCREENSHOT_DIR = process.env.REPLAY_SCREENSHOT_DIR || '';

async function replayCanvasStats(scope) {
  return scope.locator(REPLAY_CANVAS).first().evaluate((canvas) => {
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) {
      return { width: rect.width, height: rect.height, distinctColors: 0 };
    }
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const distinct = new Set();
    const stride = 4 * 97;
    for (let i = 0; i < data.length && distinct.size < 64; i += stride) {
      distinct.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    }
    return { width: rect.width, height: rect.height, distinctColors: distinct.size };
  });
}

async function readReplayTime(player) {
  const value = await player.locator('input[aria-label="Battle replay timeline"]').inputValue();
  return Number(value);
}

async function setReplayTimeline(player, seconds) {
  await player
    .locator('input[aria-label="Battle replay timeline"]')
    .evaluate((el, v) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, String(v));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, seconds);
}

async function dismissToasts(page) {
  for (let i = 0; i < 8; i++) {
    const btn = page.locator('button[aria-label="Dismiss notification"]').first();
    if ((await btn.count()) === 0) break;
    await btn.click().catch(() => {});
  }
}

async function maybeScreenshot(target, name) {
  if (!SCREENSHOT_DIR) return;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await target.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
}

async function main() {
  assertBuildArtifacts();

  const port = await getAvailablePort(4173);
  const baseUrl = `http://127.0.0.1:${port}`;
  const previewLogs = [];

  const previewProc = spawn(
    'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1' },
    }
  );

  previewProc.stdout.on('data', (chunk) => previewLogs.push(chunk.toString()));
  previewProc.stderr.on('data', (chunk) => previewLogs.push(chunk.toString()));

  let browser;
  try {
    await waitForServer(`${baseUrl}/`, 15000);

    const launchOpts = {
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    };
    if (fs.existsSync(MAC_CHROME_PATH)) {
      launchOpts.executablePath = MAC_CHROME_PATH;
    }
    browser = await chromium.launch(launchOpts);

    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    const pageErrors = [];
    const consoleErrors = [];
    const failedRequests = [];
    const badResponses = [];
    const externalRequests = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message || String(err));
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText ?? 'failed'})`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        badResponses.push(`${res.status()} ${res.url()}`);
      }
    });
    page.on('request', (req) => {
      const url = req.url();
      if (
        !url.startsWith(baseUrl) &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:')
      ) {
        externalRequests.push(url);
      }
    });

    // 1. Initial Load & Canvas Verification
    const campaignUrl = `${baseUrl}/#seed=e2e-warroom-1`;
    await page.goto(campaignUrl, { waitUntil: 'networkidle' });

    await page.waitForSelector('[data-testid="resource-bar"]');
    await page.waitForSelector('div[aria-label="Simulation speed controls"]');
    await page.waitForSelector('canvas[aria-label="24 by 24 Tactical Continent Map"]');

    // Wait a moment for rAF map draw
    await page.waitForTimeout(250);
    const canvasCheck = await page.evaluate(() => {
      const canvas = document.querySelector(
        'canvas[aria-label="24 by 24 Tactical Continent Map"]'
      );
      if (!canvas) return { ok: false, reason: 'Canvas missing' };
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return { ok: false, reason: `Zero canvas box: ${rect.width}x${rect.height}` };
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return { ok: false, reason: 'No 2D context' };
      const sample = ctx.getImageData(
        Math.floor(canvas.width / 2) - 20,
        Math.floor(canvas.height / 2) - 20,
        40,
        40
      ).data;
      const distinct = new Set();
      for (let i = 0; i < sample.length; i += 4) {
        distinct.add(`${sample[i]},${sample[i + 1]},${sample[i + 2]}`);
        if (distinct.size > 5) break;
      }
      return {
        ok: distinct.size > 3 && ctx.imageSmoothingEnabled,
        width: rect.width,
        height: rect.height,
        distinctColors: distinct.size,
      };
    });
    assert.ok(canvasCheck.ok, `Canvas failed non-blank check: ${JSON.stringify(canvasCheck)}`);
    await assertNoEmDashes(page, 'Initial Map Load');
    await assertNoHorizontalOverflow(page, 'Desktop Map Load');

    // 2. eXploit Progression (Village View: Build Queue, Policy, +10t, Research)
    await page.keyboard.press('v');
    await page.waitForSelector('h2:has-text("Architectural Precinct Plan")');

    const plan = page.locator('[aria-label="Interactive Village Precinct Plan"]');
    const plots = plan.locator('[role="button"]');
    assert.equal(await plots.count(), 14);
    const thumbnails = plots.locator('img');
    await thumbnails.evaluateAll(async images => Promise.all(images.map(image => image.decode())));
    assert.equal(await thumbnails.evaluateAll(images => new Set(images.filter(image =>
      image.naturalWidth === 256 && new URL(image.src).pathname.includes('/sprites/buildings/')
    ).map(image => image.src)).size), 14);
    const timber = plan.getByRole('button', { name: 'Timber Camp Level 2' });
    await timber.press('Enter');
    assert.equal(await timber.getAttribute('aria-pressed'), 'true');
    const builtArt = await timber.locator('img').getAttribute('src');
    await page.getByRole('tab', { name: 'Muster & Academy' }).click();
    assert.equal(await page.locator('img[data-sprite="unit"]').count(), 10);
    await assertNoHorizontalOverflow(page, 'Muster');
    await page.getByRole('tab', { name: 'Construction' }).click();
    assert.equal(await page.locator('img[data-sprite="building"]').count(), 28);

    // Queue Timber Camp upgrade (starter is Lv2 -> Upgrade to Lv3)
    const timberCard = page.locator('div', { hasText: 'Harvests Timber each tick' }).filter({
      has: page.locator('button:has-text("Upgrade to Lv3")'),
    }).last();
    await timberCard.locator('button:has-text("Upgrade to Lv3")').click();
    await page.waitForSelector('text=Timber Camp Lv3');

    assert.equal(await timber.getAttribute('data-queued'), 'true');

    // Switch to Market & Policy tab and activate Extraction Mandate
    await page.getByRole('tab', { name: 'Market & Policy' }).click();
    const extractionBtn = page.locator('button', { hasText: 'Extraction Mandate' });
    await extractionBtn.click();
    assert.equal(await extractionBtn.getAttribute('aria-pressed'), 'true');

    // Advance +10t and verify building finishes to Lv3
    await page.getByRole('tab', { name: 'Construction' }).click();
    await page.locator('button[title="Advance 10 ticks immediately"]').click();
    await page.waitForSelector('text=Tick 10');
    await page.waitForSelector('text=No construction underway');
    const timberCardAfter = page.locator('div', { hasText: 'Harvests Timber each tick' }).filter({
      has: page.locator('button:has-text("Upgrade to Lv4")'),
    }).last();
    await timberCardAfter.waitFor({ state: 'visible' });

    const upgraded = plan.getByRole('button', { name: 'Timber Camp Level 3' });
    assert.equal(await upgraded.locator('img').getAttribute('src'), builtArt);
    assert.equal(await upgraded.getAttribute('data-queued'), 'false');

    // Also queue Watchtower Lv1 (+1.25 vision radius) so nearby Barbarian Holds are revealed
    const towerCard = page.locator('div', { hasText: 'Expands Fog of War vision radius' }).filter({
      has: page.locator('button:has-text("Upgrade to Lv1")'),
    }).last();
    await towerCard.locator('button:has-text("Upgrade to Lv1")').click();
    await page.waitForSelector('text=Watchtower Lv1');

    // Open Doctrine Tech View (T), start Cartography, advance 20 ticks -> Mastered
    await page.keyboard.press('t');
    await page.waitForSelector('h1:has-text("Empire Doctrine & Relics")');
    const cartoCard = page.locator('div', { hasText: '+2 vision radius for all villages' }).filter({
      has: page.locator('button:has-text("Research")'),
    }).last();
    await cartoCard.locator('button:has-text("Research")').click();
    await page.waitForSelector('text=Researching');

    await page.locator('button[title="Advance 10 ticks immediately"]').click();
    await page.locator('button[title="Advance 10 ticks immediately"]').click();
    await page.waitForSelector('text=Tick 30');
    await page.waitForSelector('text=Mastered');
    await assertNoEmDashes(page, 'Tech View');

    // 3. eXplore & eXterminate Progression (Map View -> Surveyor -> Expedition -> Reports)
    await page.keyboard.press('m');
    await page.waitForSelector('canvas[aria-label="24 by 24 Tactical Continent Map"]');

    // Click an Unexplored Ancient Ruins entry revealed by Cartography (+2 vision) in Surveyor
    const ruinButton = page.locator('button', { hasText: 'Unexplored Ancient Ruins' }).first();
    await ruinButton.waitFor({ state: 'visible' });
    await ruinButton.click();

    // InspectorDrawer auto-selects Expedition; assign Scouts and Spearmen
    const inspector = page.locator('aside[aria-label="Tile and Mission Inspector"]');
    await inspector.locator('img[data-sprite="terrain"]').waitFor();
    await inspector.locator('img[data-sprite="unit"]').first().waitFor();
    await inspector.locator('input[aria-label="Scout count"]').fill('1');
    await inspector.locator('input[aria-label="Spearman count"]').fill('4');

    const launchExpBtn = inspector.locator('button[type="submit"]', { hasText: 'Launch Expedition March' });
    await launchExpBtn.waitFor({ state: 'visible' });
    assert.equal(await launchExpBtn.isDisabled(), false);
    await launchExpBtn.click();

    // Verify march appears in Surveyor Marches tab, then advance until it completes and returns
    await page.locator('button', { hasText: /^Marches \(/ }).click();
    await page.waitForSelector('text=expedition');

    for (let step = 0; step < 6; step++) {
      const zeroMarches = await page.locator('button', { hasText: 'Marches (0)' }).count();
      if (zeroMarches > 0) break;
      await page.locator('button[title="Advance 10 ticks immediately"]').click();
      await page.waitForTimeout(50);
    }
    await page.waitForSelector('button:has-text("Marches (0)")');

    // Open Reports View (R) and verify Expedition report is visible
    await page.keyboard.press('r');
    await page.waitForSelector('h1:has-text("Dispatch Reports & Chronicle")');
    await page.waitForSelector('text=Expedition:');
    await assertNoEmDashes(page, 'Reports View');

    // 3b. Scout & Raid a visible Barbarian Hold -> verify Espionage (Observed Infrastructure) & BattleReport
    await page.keyboard.press('m');
    await page.locator('button', { hasText: /^Points \(/ }).click();
    const barbButton = page.locator('button', { hasText: 'Barbarian Clans' }).first();
    await barbButton.waitFor({ state: 'visible' });
    await barbButton.click();

    // Dispatch Scout mission first (wait for Inspector to load target Barbarian Hold before clicking mission pill)
    await inspector.locator('text=Barbarian Clans').waitFor({ state: 'visible' });
    await inspector.getByRole('button', { name: 'Scout', exact: true }).click();
    await inspector.locator('input[aria-label="Scout count"]').fill('1');
    const launchScoutBtn = inspector.locator('button[type="submit"]', { hasText: 'Launch Scout March' });
    await launchScoutBtn.waitFor({ state: 'visible' });
    assert.equal(await launchScoutBtn.isDisabled(), false);
    await launchScoutBtn.click();

    await page.locator('button', { hasText: /^Marches \(/ }).click();
    for (let step = 0; step < 6; step++) {
      if ((await page.locator('button', { hasText: 'Marches (0)' }).count()) > 0) break;
      await page.locator('button[title="Advance 10 ticks immediately"]').click();
      await page.waitForTimeout(50);
    }
    await page.waitForSelector('button:has-text("Marches (0)")');

    // Verify EspionageReport with Observed Infrastructure renders in ReportsView
    await page.keyboard.press('r');
    await page.getByRole('button', { name: 'Espionage', exact: true }).click();
    await page.waitForSelector('text=Espionage Success:');
    await page.waitForSelector('text=Observed Infrastructure');

    // Dispatch Raid march against that Barbarian Hold
    await page.keyboard.press('m');
    await page.locator('button', { hasText: /^Points \(/ }).click();
    await barbButton.click();
    await inspector.locator('text=Barbarian Clans').waitFor({ state: 'visible' });

    await inspector.getByRole('button', { name: 'Raid', exact: true }).click();
    await inspector.locator('input[aria-label="Spearman count"]').fill('6');
    const launchRaidBtn = inspector.locator('button[type="submit"]', { hasText: 'Launch Raid March' });
    await launchRaidBtn.waitFor({ state: 'visible' });
    assert.equal(await launchRaidBtn.isDisabled(), false);
    await launchRaidBtn.click();

    await page.locator('button', { hasText: /^Marches \(/ }).click();
    for (let step = 0; step < 8; step++) {
      if ((await page.locator('button', { hasText: 'Marches (0)' }).count()) > 0) break;
      await page.locator('button[title="Advance 10 ticks immediately"]').click();
      await page.waitForTimeout(50);
    }
    await page.waitForSelector('button:has-text("Marches (0)")');

    // Verify BattleReport renders in ReportsView
    await page.keyboard.press('r');
    await page.getByRole('button', { name: 'Combat', exact: true }).click();
    await page.waitForSelector('text=Fortification & Siege');
    await page.waitForSelector('text=Plundered Resources');
    await page.locator('table img[data-sprite="unit"]').first().waitFor();
    await assertNoEmDashes(page, 'Reports View (Espionage & Battle)');

    // 3c. Auto-Battler Replay inside the Combat report: non-blank canvas, controls, theater
    await dismissToasts(page);
    const player = page.locator('section[aria-label="Auto-Battler Battle Replay"]').first();
    await player.locator(REPLAY_CANVAS).waitFor({ state: 'visible' });
    await page.waitForTimeout(500);
    const inlineStats = await replayCanvasStats(player);
    assert.ok(
      inlineStats.width > 200 && inlineStats.distinctColors > 4,
      `Battle replay canvas looks blank: ${JSON.stringify(inlineStats)}`
    );
    assert.ok(
      Math.abs(inlineStats.width / inlineStats.height - 16 / 9) < 0.05,
      `Battle replay canvas should be 16:9: ${JSON.stringify(inlineStats)}`
    );
    assert.ok((await readReplayTime(player)) > 0, 'Inline replay should autoplay');

    // 4x to the end, then Replay restarts from 0
    const speed4 = player.getByRole('button', { name: '4x', exact: true });
    await speed4.click();
    assert.equal(await speed4.getAttribute('aria-pressed'), 'true');
    await player.getByRole('button', { name: 'Replay Battle', exact: true }).waitFor({ timeout: 20000 });
    const replayMax = Number(
      await player.locator('input[aria-label="Battle replay timeline"]').getAttribute('max')
    );
    assert.ok(replayMax > 5, `Replay duration too short: ${replayMax}`);
    assert.ok(Math.abs((await readReplayTime(player)) - replayMax) < 0.05, 'Replay should pause at the end');
    await player.getByRole('button', { name: 'Replay', exact: true }).click();
    await page.waitForTimeout(250);
    const replayT = await readReplayTime(player);
    assert.ok(replayT > 0 && replayT < replayMax, `Replay did not restart: t=${replayT}`);

    // 2x speed, then scrub to the midpoint and to the start
    const speed2 = player.getByRole('button', { name: '2x', exact: true });
    await speed2.click();
    assert.equal(await speed2.getAttribute('aria-pressed'), 'true');
    assert.equal(await speed4.getAttribute('aria-pressed'), 'false');
    await setReplayTimeline(player, replayMax / 2);
    await page.waitForTimeout(150);
    const scrubbedT = await readReplayTime(player);
    assert.ok(Math.abs(scrubbedT - replayMax / 2) < 0.05, `Scrub failed: t=${scrubbedT}`);
    assert.equal(
      await player.getByRole('button', { name: 'Play replay', exact: true }).count(),
      1,
      'Scrubbing should pause playback'
    );
    assert.ok((await replayCanvasStats(player)).distinctColors > 4, 'Canvas blank after scrub');
    await player.locator('input[aria-label="Battle replay timeline"]').press('Home');
    assert.equal(await readReplayTime(player), 0);

    // Phase pills jump the timeline
    const phasePills = player.locator('[aria-label="Battle phases"] button');
    const phaseCount = await phasePills.count();
    assert.ok(phaseCount >= 3, `Expected at least 3 replay phases, got ${phaseCount}`);
    await phasePills.last().click();
    assert.equal(await phasePills.last().getAttribute('aria-current'), 'step');
    assert.ok((await readReplayTime(player)) > 0);
    await assertNoEmDashes(page, 'Battle Replay Controls');

    // Expand into theater and close with Escape
    await player.getByRole('button', { name: 'Expand to theater mode' }).click();
    const theater = page.locator(THEATER_DIALOG);
    await theater.waitFor({ state: 'visible' });
    assert.equal(await theater.getAttribute('aria-modal'), 'true');
    await page.keyboard.press('Escape');
    await theater.waitFor({ state: 'detached' });

    // Sample Siege theater runs with zero game state mutation
    const reportsBefore = await page
      .locator('button', { hasText: /^Reports \(\d+\)$/ })
      .first()
      .innerText();
    await page.getByRole('button', { name: 'Watch Sample Siege' }).first().click();
    await theater.waitFor({ state: 'visible' });
    await page.waitForTimeout(1500);
    const theaterStats = await replayCanvasStats(theater);
    assert.ok(
      theaterStats.width > inlineStats.width && theaterStats.distinctColors > 4,
      `Theater canvas should be larger and non-blank: ${JSON.stringify(theaterStats)}`
    );
    const samplePhases = await theater.locator('[aria-label="Battle phases"] button').allInnerTexts();
    assert.equal(samplePhases.length, 5, `Sample Siege should show 5 phases: ${samplePhases.join(', ')}`);
    await setReplayTimeline(theater, Number(
      await theater.locator('input[aria-label="Battle replay timeline"]').getAttribute('max')
    ) * 0.55);
    await page.waitForTimeout(150);
    await maybeScreenshot(page, 'replay-theater-desktop.png');
    await assertNoEmDashes(page, 'Sample Siege Theater');
    await assertNoHorizontalOverflow(page, 'Sample Siege Theater');
    await page.keyboard.press('Escape');
    await theater.waitFor({ state: 'detached' });
    assert.equal(
      await page.locator('button', { hasText: /^Reports \(\d+\)$/ }).first().innerText(),
      reportsBefore,
      'Sample Siege must not add reports'
    );

    // 4. eXpand Progression (Settle (12, 11) via Coordinate Jump -> Verify 2 villages)
    await page.keyboard.press('m');
    await page.locator('button', { hasText: /^Points \(/ }).click();
    await page.locator('#jump-x').fill('12');
    await page.locator('#jump-y').fill('11');
    await page.locator('button[type="submit"]', { hasText: 'Jump' }).click();

    // InspectorDrawer selects (12, 11) plains tile and auto-selects Settle
    await inspector.locator('text=(12, 11)').waitFor({ state: 'visible' });
    await inspector.getByRole('button', { name: 'Settle', exact: true }).click();
    await inspector.locator('input[aria-label="Settler count"]').fill('1');
    await inspector.locator('input[aria-label="Spearman count"]').fill('2');
    const launchSettleBtn = inspector.locator('button[type="submit"]', { hasText: 'Launch Settle March' });
    await launchSettleBtn.waitFor({ state: 'visible' });
    assert.equal(await launchSettleBtn.isDisabled(), false);
    await launchSettleBtn.click();

    await page.locator('button[title="Advance 10 ticks immediately"]').click();

    // Verify TopBar switcher now has 2 villages
    await page.waitForFunction(() => {
      const sel = document.querySelector('#active-village-select');
      return sel && sel.querySelectorAll('option').length === 2;
    });

    // Check Empire View (E) shows Crownlands Holdings (2)
    await page.keyboard.press('e');
    await page.waitForSelector('h2:has-text("Crownlands Holdings (2)")');
    assert.equal(await page.locator('table img[data-sprite="settlement"]').count(), 2);
    await assertNoEmDashes(page, 'Empire View');

    // 5. Niceties: ? Shortcuts Modal, Escape close, Export JSON, Reload Persistence
    await page.keyboard.press('?');
    await page.waitForSelector('div[role="dialog"][aria-label="Keyboard Shortcuts"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('div[role="dialog"][aria-label="Keyboard Shortcuts"]', {
      state: 'detached',
    });

    // Export JSON download check
    await page.locator('button[title="Campaign & Saves"]').click();
    await page.waitForSelector('div[role="dialog"][aria-label="Campaign & Save Archives"]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('button', { hasText: 'Export JSON' }).click(),
    ]);
    const downloadPath = await download.path();
    assert.ok(downloadPath, 'Expected JSON export download path');
    const exportedJson = JSON.parse(fs.readFileSync(downloadPath, 'utf8'));
    assert.equal(exportedJson.v, 1);
    assert.ok(exportedJson.data.tick >= 40, `Expected exported tick >= 40, got ${exportedJson.data.tick}`);
    const exportedPlayerVillages = Object.values(exportedJson.data.villages).filter(
      (v) => v.ownerId === 'faction_player'
    );
    assert.equal(exportedPlayerVillages.length, 2);
    await page.keyboard.press('Escape');

    // Wait for debounced autosave (550ms) and verify persistence across reload
    await page.waitForTimeout(750);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => {
      const sel = document.querySelector('#active-village-select');
      return sel && sel.querySelectorAll('option').length === 2;
    });
    const tickAfterReload = await page.evaluate(() => document.body.innerText);
    assert.match(tickAfterReload, /Tick\s+[4-9]\d|Tick\s+\d{3,}/);

    // 6. Responsive Layout Checks (1280x800 & 390x844)
    for (const viewKey of ['m', 'v', 'r', 't', 'e']) {
      await page.keyboard.press(viewKey);
      await page.waitForTimeout(80);
      await assertNoHorizontalOverflow(page, `Desktop 1280x800 view=${viewKey}`);
      await assertNoEmDashes(page, `Desktop 1280x800 view=${viewKey}`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    for (const viewKey of ['m', 'v', 'r', 't', 'e']) {
      await page.keyboard.press(viewKey);
      await page.waitForTimeout(100);
      await assertNoHorizontalOverflow(page, `Mobile 390x844 view=${viewKey}`);
      await assertNoEmDashes(page, `Mobile 390x844 view=${viewKey}`);
    }

    // Mobile battle replay: inline Combat report and Sample Siege theater fit 390px
    await page.keyboard.press('r');
    await page.getByRole('button', { name: 'Combat', exact: true }).click();
    const mobilePlayer = page.locator('section[aria-label="Auto-Battler Battle Replay"]').first();
    await mobilePlayer.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const mobileStats = await replayCanvasStats(mobilePlayer);
    assert.ok(mobileStats.distinctColors > 4, `Mobile replay canvas blank: ${JSON.stringify(mobileStats)}`);
    await assertNoHorizontalOverflow(page, 'Mobile 390x844 Battle Replay');
    await maybeScreenshot(page, 'replay-inline-mobile.png');
    await page.getByRole('button', { name: 'Watch Sample Siege' }).first().click();
    await page.locator(THEATER_DIALOG).waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page, 'Mobile 390x844 Sample Siege Theater');
    await page.keyboard.press('Escape');
    await page.locator(THEATER_DIALOG).waitFor({ state: 'detached' });

    // Also test mobile Inspector slide-over drawer opens cleanly without overflow and closes via Escape
    await page.keyboard.press('m');
    await page.waitForTimeout(80);

    // Pinch-to-zoom checks: (a) two-finger touch pinch spreads zoom without popping mobile inspector,
    // and (b) trackpad ctrl+wheel pinch zooms smoothly and prevents default browser zoom.
    const pinchResult = await page.evaluate(() => {
      const canvas = document.querySelector('canvas[aria-label="24 by 24 Tactical Continent Map"]');
      if (!canvas) return { ok: false, reason: 'missing canvas' };
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const beforeZoom = Number(canvas.getAttribute('data-zoom') || '0');

      const firePtr = (type, id, x, y) => {
        canvas.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: id,
            pointerType: 'touch',
            isPrimary: id === 1,
            clientX: x,
            clientY: y,
          })
        );
      };
      firePtr('pointerdown', 1, cx - 35, cy);
      firePtr('pointerdown', 2, cx + 35, cy);
      firePtr('pointermove', 1, cx - 70, cy);
      firePtr('pointermove', 2, cx + 70, cy);
      firePtr('pointerup', 1, cx - 70, cy);
      firePtr('pointerup', 2, cx + 70, cy);

      const wheelEv = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        deltaY: 40,
        clientX: cx,
        clientY: cy,
      });
      const wheelNotPrevented = canvas.dispatchEvent(wheelEv);
      return {
        ok: true,
        beforeZoom,
        wheelPrevented: !wheelNotPrevented,
      };
    });
    assert.equal(pinchResult.ok, true, `Pinch setup failed: ${JSON.stringify(pinchResult)}`);
    assert.equal(pinchResult.wheelPrevented, true, 'Trackpad ctrl+wheel pinch must call preventDefault()');
    await page.waitForTimeout(80);
    const afterPinchZoom = Number(
      await page.locator('canvas[aria-label="24 by 24 Tactical Continent Map"]').getAttribute('data-zoom')
    );
    assert.ok(
      afterPinchZoom > pinchResult.beforeZoom,
      `Expected two-finger pinch to increase zoom (${pinchResult.beforeZoom} -> ${afterPinchZoom})`
    );
    assert.equal(
      await page.locator('div[role="dialog"][aria-label="Tile Inspector"]').count(),
      0,
      'Two-finger pinch must not accidentally open mobile Tile Inspector'
    );

    const mobileDialog = page.locator('div[role="dialog"][aria-label="Tile Inspector"]');
    if ((await mobileDialog.count()) === 0) {
      const inspectMobileBtn = page.locator('button', { hasText: /^Inspect \(/ });
      if ((await inspectMobileBtn.count()) > 0) {
        await inspectMobileBtn.click();
        await mobileDialog.waitFor({ state: 'visible' });
      }
    }
    if ((await mobileDialog.count()) > 0) {
      await assertNoHorizontalOverflow(page, 'Mobile 390x844 Inspector Drawer');
      await page.keyboard.press('Escape');
      await mobileDialog.waitFor({ state: 'detached' });
    }

    assert.deepEqual(pageErrors, [], `Uncaught pageerror(s): ${pageErrors.join('\n')}`);
    assert.deepEqual(consoleErrors, [], `Console error(s): ${consoleErrors.join('\n')}`);
    assert.deepEqual(failedRequests, [], `Failed network request(s): ${failedRequests.join('\n')}`);
    assert.deepEqual(badResponses, [], `HTTP >=400 response(s): ${badResponses.join('\n')}`);
    assert.deepEqual(
      externalRequests,
      [],
      `External network request(s) detected (bundle must be offline-hermetic): ${externalRequests.join('\n')}`
    );

    console.log(
      `PASS: CROWN & PALISADE E2E verified at ${baseUrl} (0 console/page/network errors, 2 villages settled, ruin explored, battle replay + theater verified, export & reload persistence verified, 1280x800 & 390x844 clean).`
    );
  } catch (err) {
    console.error('Preview server output:\n' + previewLogs.join(''));
    throw err;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (!previewProc.killed) {
      previewProc.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 250));
      if (previewProc.exitCode === null) {
        previewProc.kill('SIGKILL');
      }
    }
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
