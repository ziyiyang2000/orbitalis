// Captures README screenshots from a production build: npm run build && node scripts/screenshots.mjs
// Uses the system Chrome (set CHROME_PATH to override).
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const PORT = 4183;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], {
  stdio: "inherit",
  detached: true,
});
const base = `http://localhost:${PORT}/`;

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("preview server did not start");
}

async function capture(
  browser,
  { query, path, wait, speed, viewport = { width: 1440, height: 900 }, mobile = false, setup },
) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  await page.goto(`${base}?shot=${Date.now()}${query}`);
  if (speed) {
    await page.evaluate((s) => {
      const el = document.getElementById("speed");
      el.value = s;
      el.dispatchEvent(new Event("input"));
    }, speed);
  }
  if (setup) await page.evaluate(setup);
  await page.waitForTimeout(wait);
  await page.screenshot({ path });
  console.log("wrote", path);
  await page.close();
}

try {
  await waitForServer();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" });
  await capture(browser, { query: "#p=collision", path: "docs/collision.png", wait: 30000, speed: "5" });
  await capture(browser, { query: "#p=galaxy", path: "docs/galaxy.png", wait: 12000, speed: "2" });
  await capture(browser, { query: "#p=figure8", path: "docs/figure8.png", wait: 10000, speed: "2" });
  await capture(browser, {
    query: "#p=galaxy",
    path: "docs/quadtree.png",
    wait: 4000,
    setup: () => document.getElementById("t-tree").click(),
  });
  await capture(browser, { query: "#p=solar&lang=zh", path: "docs/solar-zh.png", wait: 6000 });
  await capture(browser, {
    query: "#p=binary",
    path: "docs/mobile.png",
    wait: 8000,
    viewport: { width: 390, height: 844 },
    mobile: true,
  });
  await browser.close();
} finally {
  try {
    process.kill(-server.pid);
  } catch {
    /* already exited */
  }
}
