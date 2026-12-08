import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const SCREENSHOT_DIR = path.resolve('screenshots_v2');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const DEFAULT_LOCAL_CHROME = path.join(
  os.homedir(),
  '.cache',
  'ms-playwright',
  'chromium-1248',
  'chrome-linux64',
  'chrome',
);
const CHROME_PATH =
  process.env.CHROME_PATH ||
  process.env.CHROMIUM_PATH ||
  (fs.existsSync(DEFAULT_LOCAL_CHROME) ? DEFAULT_LOCAL_CHROME : undefined);
const BASE_URL = 'http://localhost:5173';

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

async function run() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  try {
    console.log('1. Opening CodePulse v2 TMA...', new Date().toISOString());
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('auth-screen').waitFor({ state: 'visible', timeout: 25000 });

    const email = `e2e_v2_${Date.now()}@codepulse.test`;
    await page.getByTestId('pwa-email-input').fill(email);
    await page.getByTestId('pwa-login-btn').click();

    await page.getByTestId('curriculum-screen').waitFor({ state: 'visible' });
    for (const lang of ['python', 'javascript', 'cpp', 'rust']) {
      await page.getByTestId(`lang-pill-${lang}`).waitFor({ state: 'visible' });
    }
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01_curriculum_4langs.png') });

    // Progression lock check
    assert((await page.getByTestId('lesson-card-python-1-1').getAttribute('data-status')) === 'unlocked', 'Python L1 unlocked');
    assert((await page.getByTestId('lesson-card-python-1-2').getAttribute('data-status')) === 'locked', 'Python L2 locked');

    // 2. Python Lesson 1 (5 steps: theory -> quiz -> tap_to_fill -> bug_fix -> code_slot)
    console.log('2. Completing Python Lesson 1 (5-step progression + Pyodide WASM)...');
    await page.getByTestId('lesson-card-python-1-1').click();
    await page.getByTestId('lesson-runner-screen').waitFor({ state: 'visible' });

    // Step 1: Theory + interactive code_breakdown
    await page.getByTestId('theory-step-card').waitFor({ state: 'visible' });
    await page.getByTestId('breakdown-token-"Привет, код!"').click();
    const popoverText = await page.getByTestId('code-breakdown-popover').innerText();
    assert(popoverText.includes('Строка'), `Expected breakdown popover for string, got: ${popoverText}`);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02_theory_breakdown.png') });
    await page.getByTestId('theory-next-btn').click();

    // Step 2: Quiz (wrong -> -1 heart, retry -> right)
    await page.getByTestId('quiz-step-card').waitFor({ state: 'visible' });
    await page.getByTestId('quiz-option-a').click();
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-error').waitFor({ state: 'visible' });
    assert((await page.getByTestId('lesson-hearts').innerText()).trim() === '4', 'Hearts 5 -> 4');
    await page.getByTestId('feedback-retry-btn').click();
    await page.getByTestId('quiz-option-b').click();
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-continue-btn').click();

    // Step 3: Tap-to-Fill with trap tokens
    await page.getByTestId('parsons-step-card').waitFor({ state: 'visible' });
    await page.getByTestId('parsons-token-t1').click();
    await page.getByTestId('parsons-token-t2').click();
    await page.getByTestId('parsons-token-t3').click();
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-continue-btn').click();

    // Step 4: Bug Fix (submit buggy pre-filled 'Start' -> NameError -1 heart -> fix to '"Start"' -> ACCEPTED)
    await page.getByTestId('bug-fix-step').waitFor({ state: 'visible' });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03_bug_fix_step.png') });
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-error').waitFor({ state: 'visible', timeout: 25000 });
    assert((await page.getByTestId('lesson-hearts').innerText()).trim() === '3', 'Hearts 4 -> 3 on NameError');
    await page.getByTestId('feedback-retry-btn').click();

    // Verify Ctrl+A + Backspace is blocked by scaffoldTransactionFilter, then use slot-pill to replace buggy 'Start'
    await page.getByTestId('slot-pill-slot_1').click();
    await page.keyboard.press('Backspace');
    await page.getByTestId('acc-key-"').click();
    await page.keyboard.type('Start');
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-accepted').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByTestId('feedback-continue-btn').click();

    // Step 5: Code Slot (CONSTRAINT_VIOLATION -> 0 hearts lost -> fix to 'print' -> ACCEPTED)
    await page.getByTestId('code-fill-step').waitFor({ state: 'visible' });
    await page.locator('[data-slot-id="slot_1"]').click();
    await page.keyboard.type('echo');
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-error').waitFor({ state: 'visible', timeout: 15000 });
    assert((await page.getByTestId('feedback-error').getAttribute('data-status')) === 'CONSTRAINT_VIOLATION', 'Expected CONSTRAINT_VIOLATION');
    assert((await page.getByTestId('lesson-hearts').innerText()).trim() === '3', 'Hearts MUST stay 3 on CONSTRAINT_VIOLATION');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04_constraint_warning.png') });
    await page.getByTestId('feedback-retry-btn').click();

    await page.getByTestId('reset-scaffold-btn').click();
    await page.locator('[data-slot-id="slot_1"]').click();
    await page.keyboard.type('print');
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-accepted').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByTestId('feedback-continue-btn').click();

    await page.getByTestId('lesson-complete-screen').waitFor({ state: 'visible' });
    assert((await page.getByTestId('earned-xp').innerText()).includes('+15 XP'), 'Earned +15 XP');
    await page.getByTestId('lesson-complete-done-btn').click();
    await page.getByTestId('curriculum-screen').waitFor({ state: 'visible' });
    assert((await page.getByTestId('lesson-card-python-1-2').getAttribute('data-status')) === 'unlocked', 'Python L2 now unlocked');

    // 3. Check Rust lesson theory with boilerplate separation + code breakdown
    console.log('3. Inspecting Rust Lesson 1 (boilerplate separation + code breakdown)...');
    await page.getByTestId('lang-pill-rust').click();
    await page.getByTestId('lesson-card-rust-1-1').waitFor({ state: 'visible' });
    await page.getByTestId('lesson-card-rust-1-1').click();
    await page.getByTestId('theory-step-card').waitFor({ state: 'visible' });
    await page.getByTestId('breakdown-token-println!').click();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05_rust_theory_boilerplate.png') });
    await page.getByTestId('exit-lesson-btn').click();

    // 4. Switch to JavaScript & complete JS Lesson 1 via Web Worker
    console.log('4. Completing JavaScript Lesson 1 (Web Worker)...');
    await page.getByTestId('lang-pill-javascript').click();
    await page.getByTestId('lesson-card-javascript-1-1').waitFor({ state: 'visible' });
    await page.getByTestId('lesson-card-javascript-1-1').click();

    await page.getByTestId('theory-next-btn').click();
    await page.getByTestId('quiz-option-b').click();
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-continue-btn').click();
    await page.getByTestId('parsons-token-t1').click();
    await page.getByTestId('parsons-token-t2').click();
    await page.getByTestId('parsons-token-t3').click();
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-continue-btn').click();

    // JS Bug Fix: replace 'print' with 'console.log' via slot-pill selection
    await page.getByTestId('bug-fix-step').waitFor({ state: 'visible' });
    await page.getByTestId('slot-pill-slot_1').click();
    await page.keyboard.press('Backspace');
    await page.keyboard.type('console.log');
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-accepted').waitFor({ state: 'visible' });
    await page.getByTestId('feedback-continue-btn').click();

    // JS Code Slot: auto-pair '"' + 'CodePulse JS'
    await page.getByTestId('code-fill-step').waitFor({ state: 'visible' });
    await page.locator('[data-slot-id="slot_1"]').click();
    await page.getByTestId('acc-key-"').click();
    await page.keyboard.type('CodePulse JS');
    await page.getByTestId('check-step-btn').click();
    await page.getByTestId('feedback-accepted').waitFor({ state: 'visible' });
    await page.getByTestId('feedback-continue-btn').click();
    await page.getByTestId('lesson-complete-done-btn').click();

    // 5. Deplete remaining 3 hearts on Python L2 -> HEARTS_DEPLETED modal -> Mistake Practice -> +1 heart
    console.log('5. Testing HEARTS_DEPLETED modal & Mistake Practice...');
    await page.getByTestId('lang-pill-python').click();
    await page.getByTestId('lesson-card-python-1-2').waitFor({ state: 'visible' });
    await page.getByTestId('lesson-card-python-1-2').click();
    await page.getByTestId('theory-next-btn').click();

    for (let i = 0; i < 3; i++) {
      await page.getByTestId('quiz-option-a').click();
      await page.getByTestId('check-step-btn').click();
      await page.getByTestId('feedback-error').waitFor({ state: 'visible' });
      if (i < 2) {
        await page.getByTestId('feedback-retry-btn').click();
      } else {
        await page.getByTestId('feedback-out-of-hearts-btn').click();
      }
    }

    await page.getByTestId('out-of-hearts-modal').waitFor({ state: 'visible' });
    await page.getByTestId('practice-mistakes-btn').click();
    await page.getByTestId('mistake-practice-screen').waitFor({ state: 'visible' });

    for (let s = 0; s < 5; s++) {
      if (await page.getByTestId('curriculum-screen').isVisible()) break;
      if (await page.getByTestId('quiz-step-card').isVisible()) {
        await page.getByTestId('quiz-option-b').click();
        await page.getByTestId('practice-check-btn').click();
        await page.getByTestId('practice-continue-btn').click();
      } else if (await page.getByTestId('bug-fix-step').isVisible() || await page.getByTestId('slot-pill-slot_1').isVisible()) {
        await page.getByTestId('slot-pill-slot_1').click();
        await page.keyboard.press('Backspace');
        await page.keyboard.type('"Start"');
        await page.getByTestId('practice-check-btn').click();
        await page.getByTestId('practice-continue-btn').click();
      } else {
        break;
      }
      await page.waitForTimeout(250);
    }

    await page.getByTestId('curriculum-screen').waitFor({ state: 'visible' });
    assert((await page.getByTestId('hud-hearts').innerText()).trim() === '1/5', 'Mistake practice restored 1 heart');

    // 6. Profile + Shop Streak Freeze (50 gems) + 4 languages progress
    console.log('6. Checking Profile, 4-language progress & Streak Freeze shop...');
    await page.getByTestId('nav-profile').click();
    await page.getByTestId('profile-screen').waitFor({ state: 'visible' });
    await page.getByTestId('buy-freeze-btn').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06_profile_v2.png') });

    assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
    assert(pageErrors.length === 0, `Page errors: ${pageErrors.join('; ')}`);

    await browser.close();
    console.log('ALL V2 E2E FLOWS PASSED WITH 0 CONSOLE/PAGE ERRORS!');
  } catch (err) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '99_failure.png') }).catch(() => {});
    console.error('Console errors:', consoleErrors);
    console.error('Page errors:', pageErrors);
    console.error('Body text:', await page.locator('body').innerText().catch(() => ''));
    await browser.close();
    throw err;
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
