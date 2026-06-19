const { chromium } = require("playwright");
const path = require("path");

async function pause(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const baseUrl = (process.env.TOPICLINK_BASE_URL || "http://127.0.0.1:8090").replace(/\/+$/, "");
  const videoDir = process.env.TOPICLINK_VIDEO_DIR || path.join(process.cwd(), "outputs", "演示录屏", "_raw");
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    recordVideo: { dir: videoDir, size: { width: 1440, height: 960 } }
  });
  const page = await context.newPage();

  await page.goto(`${baseUrl}/app/index.html`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await pause(6000);

  await page.goto(`${baseUrl}/app/workflows.html`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForSelector("#workflowRuntimeState", { timeout: 10000 }).catch(() => null);
  await pause(9000);

  await page.goto(`${baseUrl}/app/model-routing.html`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await pause(7000);

  await page.goto(`${baseUrl}/app/review.html`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await pause(6000);

  await context.close();
  await browser.close();
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
