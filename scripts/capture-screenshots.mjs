import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const PROJECT_ROOT = process.cwd();
const PORT = Number(process.env.SCREENSHOT_PORT ?? 3048);
const BASE_URL = process.env.SCREENSHOT_URL ?? `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.resolve(PROJECT_ROOT, "public", "screenshots");

const SHOTS = {
  hero: path.join(OUT_DIR, "01-smart-split-hero.png"),
  inspector: path.join(OUT_DIR, "02-blink-action-inspector.png"),
  receipts: path.join(OUT_DIR, "03-solscan-verified-receipts.png"),
};

function resolveChromiumExecutable() {
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return defaultPath;
    }
  } catch {
    // Fallback to cached local ms-playwright Chromium binaries
  }

  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const cacheDir = path.join(localAppData, "ms-playwright");
    if (fs.existsSync(cacheDir)) {
      const dirs = fs
        .readdirSync(cacheDir)
        .filter((d) => d.startsWith("chromium-"))
        .sort()
        .reverse();
      for (const dir of dirs) {
        for (const candidate of [
          path.join(cacheDir, dir, "chrome-win64", "chrome.exe"),
          path.join(cacheDir, dir, "chrome-win", "chrome.exe"),
        ]) {
          if (fs.existsSync(candidate)) {
            return candidate;
          }
        }
      }
    }
  }

  return undefined;
}

async function waitForServerReady(url, timeoutMs = 35000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for production server at ${url}`);
}

function startProductionServer() {
  const isWin = process.platform === "win32";
  const nextBin = path.resolve(
    PROJECT_ROOT,
    "node_modules",
    ".bin",
    isWin ? "next.cmd" : "next"
  );

  const child = isWin
    ? spawn("cmd.exe", ["/c", nextBin, "start", "-H", "127.0.0.1", "-p", String(PORT)], {
        cwd: PROJECT_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, NODE_ENV: "production" },
      })
    : spawn(nextBin, ["start", "-H", "127.0.0.1", "-p", String(PORT)], {
        cwd: PROJECT_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, NODE_ENV: "production" },
      });

  child.stdout?.on("data", (chunk) => {
    process.stdout.write(`[next start] ${chunk}`);
  });
  child.stderr?.on("data", (chunk) => {
    process.stderr.write(`[next start err] ${chunk}`);
  });

  return child;
}

function stopProcessTree(child) {
  if (!child || child.killed || !child.pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function run() {
  let server = null;
  let browser = null;

  try {
    if (!process.env.SCREENSHOT_URL) {
      server = startProductionServer();
      await waitForServerReady(BASE_URL, 40000);
    }

    // Probe live backend endpoints first for verification summary
    const quoteRes = await fetch(`${BASE_URL}/api/coingecko/quote?fiat=usd`);
    const quoteJson = await quoteRes.json();
    const actionGetRes = await fetch(
      `${BASE_URL}/api/actions/split?title=Team+Dinner&fiat=usd&total=90&ways=3&token=solana`
    );
    const actionGetJson = await actionGetRes.json();

    const executablePath = resolveChromiumExecutable();
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err instanceof Error ? err.message : String(err));
    });

    fs.mkdirSync(OUT_DIR, { recursive: true });

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });

    // Wait for real Devnet slot > 300,000,000
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="live-slot-value"]');
        if (!el) return false;
        const digits = (el.textContent ?? "").replace(/[^0-9]/g, "");
        return digits.length > 0 && Number(digits) > 300_000_000;
      },
      { timeout: 25000 }
    );

    // Wait for real CoinGecko quotes to render in Your Share hero
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="your-share-hero"]');
        return Boolean(el && el.textContent && el.textContent.includes("SOL") && !el.textContent.includes("…"));
      },
      { timeout: 25000 }
    );

    // Wait for real Devnet finalized receipts with Solscan links
    await page
      .waitForSelector('[data-testid="live-tx-list"] a[href*="solscan.io/tx/"]', {
        timeout: 20000,
      })
      .catch(() => {});

    await page.waitForTimeout(500);

    // Screenshot 1: Hero — Team Dinner 3 ways + CoinGecko 4-token Sparklines & Volatility Shield
    await page.screenshot({ path: SHOTS.hero, fullPage: false });

    // Screenshot 2: Switch to EUR Hackathon Airbnb preset + Open Solana Blink Action JSON Inspector
    await page.locator('[data-testid="preset-hackathon-airbnb"]').click();
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="your-share-hero"]');
        return Boolean(el && el.textContent && el.textContent.includes("EUR") && el.textContent.includes("SOL"));
      },
      { timeout: 20000 }
    );

    await page.locator('[data-testid="preview-action-json-btn"]').click();
    await page.waitForSelector('[data-testid="action-json-output"]', { timeout: 20000 });
    await page.waitForTimeout(450);

    await page.screenshot({ path: SHOTS.inspector, fullPage: false });

    // Close inspector drawer, return to Team Dinner, activate Judge Burner & execute 1-Click Pay My Share
    await page.locator('button[aria-label="Close inspector drawer"]').click();
    await page.locator('[data-testid="preset-team-dinner"]').click();
    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="your-share-hero"]');
        return Boolean(el && el.textContent && el.textContent.includes("USD"));
      },
      { timeout: 15000 }
    );

    await page.locator('[data-testid="pay-share-btn"]').click();
    await page.waitForSelector('[data-testid="burner-active-panel"]', { timeout: 20000 });
    await page.waitForSelector('[data-testid="local-split-receipt"]', { timeout: 25000 });

    // Let airdrop status settle cleanly if still pending
    await page
      .waitForFunction(
        () => !document.body.innerText.includes("Requesting 1.0 Devnet SOL"),
        { timeout: 12000 }
      )
      .catch(() => {});
    await page.waitForTimeout(500);

    // Screenshot 3: Active Judge Burner + Verified Split Receipt + Live Devnet Solscan Feed
    await page.screenshot({ path: SHOTS.receipts, fullPage: false });

    // Strict assertions
    const slotText = (await page.locator('[data-testid="live-slot-value"]').textContent()) ?? "";
    const slotValue = Number(slotText.replace(/[^0-9]/g, ""));
    const txLinksCount = await page
      .locator('[data-testid="live-tx-list"] a[href*="solscan.io/tx/"]')
      .count();

    if (!(slotValue > 300_000_000)) {
      throw new Error(`Expected live Devnet slot > 300,000,000, got ${slotValue}`);
    }
    if (consoleErrors.length !== 0) {
      throw new Error(`Expected 0 console.error messages, got ${consoleErrors.length}:\n${consoleErrors.join("\n")}`);
    }
    if (pageErrors.length !== 0) {
      throw new Error(`Expected 0 pageerror exceptions, got ${pageErrors.length}:\n${pageErrors.join("\n")}`);
    }

    console.log("SCREENSHOT_CAPTURE_PASS");
    console.log(
      JSON.stringify(
        {
          viewport: "1440x900",
          liveSlot: slotValue,
          solscanReceiptLinks: txLinksCount,
          consoleErrorCount: consoleErrors.length,
          pageErrorCount: pageErrors.length,
          screenshots: SHOTS,
          liveQuoteSummary: {
            fiat: quoteJson.fiat,
            tier: quoteJson.tier,
            cacheStatus: quoteJson.cacheStatus,
            fetchedAt: quoteJson.fetchedAt,
            tokens: Array.isArray(quoteJson.tokens)
              ? quoteJson.tokens.map((t) => ({
                  symbol: t.symbol,
                  price: t.currentPrice,
                  change24h: t.priceChange24h,
                  amplitude24hPct: t.amplitude24hPct,
                  shield: t.volatilityShield?.label,
                  sparklinePoints: t.sparkline7d?.length ?? 0,
                }))
              : [],
          },
          liveActionSummary: {
            type: actionGetJson.type,
            title: actionGetJson.title,
            label: actionGetJson.label,
            actionsCount: actionGetJson.links?.actions?.length ?? 0,
            blinksplit: actionGetJson.blinksplit,
          },
        },
        null,
        2
      )
    );
  } finally {
    if (browser) {
      await browser.close();
    }
    stopProcessTree(server);
  }
}

run().catch((err) => {
  console.error("SCREENSHOT_CAPTURE_FAIL:", err);
  process.exit(1);
});
