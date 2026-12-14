import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const PROJECT_ROOT = process.cwd();
const PORT = Number(process.env.VERIFY_PORT ?? 3042);
const BASE_URL = process.env.HERO_URL ?? `http://127.0.0.1:${PORT}`;
const ARTIFACT_PATH = path.resolve(PROJECT_ROOT, "artifacts", "hero-1440x900.png");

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

async function waitForServerReady(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting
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
    if (!process.env.HERO_URL) {
      server = startProductionServer();
      await waitForServerReady(BASE_URL, 35000);
    }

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
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err instanceof Error ? err.message : String(err));
    });

    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 30000 });

    await page.waitForFunction(
      () => {
        const el = document.querySelector('[data-testid="live-slot-value"]');
        if (!el) return false;
        const digits = (el.textContent ?? "").replace(/[^0-9]/g, "");
        return digits.length > 0 && Number(digits) > 300_000_000;
      },
      { timeout: 25000 }
    );

    await page.locator('[data-testid="judge-burner-btn"]').click();
    await page.waitForSelector('[data-testid="burner-active-panel"]', { timeout: 15000 });
    const burnerPubkey = (await page.locator('[data-testid="burner-pubkey"]').textContent())?.trim() ?? "";

    fs.mkdirSync(path.dirname(ARTIFACT_PATH), { recursive: true });
    await page.screenshot({ path: ARTIFACT_PATH, fullPage: false });

    if (consoleErrors.length !== 0 || pageErrors.length !== 0) {
      throw new Error(`Console/page errors detected: ${JSON.stringify({ consoleErrors, pageErrors })}`);
    }

    console.log("PLAYWRIGHT_HERO_VERIFICATION_PASS", { burnerPubkey, screenshot: ARTIFACT_PATH });
  } finally {
    if (browser) await browser.close();
    stopProcessTree(server);
  }
}

run().catch((err) => {
  console.error("PLAYWRIGHT_HERO_VERIFICATION_FAIL:", err);
  process.exit(1);
});
