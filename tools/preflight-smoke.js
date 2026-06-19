const { chromium } = require("playwright");

async function main() {
  const baseUrl = (process.env.TOPICLINK_BASE_URL || "http://127.0.0.1:8090").replace(/\/+$/, "");
  const screenshotPath = process.env.TOPICLINK_PREFLIGHT_SCREENSHOT;
  const pages = [
    ["index", `${baseUrl}/app/index.html`],
    ["model", `${baseUrl}/app/model-routing.html`],
    ["assistants", `${baseUrl}/app/digital-assistants.html`],
    ["workstations", `${baseUrl}/app/workstations.html`],
    ["workflows", `${baseUrl}/app/workflows.html`],
    ["review", `${baseUrl}/app/review.html`],
    ["settings", `${baseUrl}/app/settings.html`]
  ];

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const results = [];
  for (const [name, url] of pages) {
    const errors = [];
    const warns = [];
    const bad = [];
    const ignoredConsole = [];
    page.removeAllListeners("console");
    page.removeAllListeners("response");
    page.removeAllListeners("pageerror");
    page.on("console", (msg) => {
      const text = msg.text();
      const knownFlowWorkbenchNoise = name === "workflows" && (
        text.includes("Duplicate request: /api/v1/projects/") ||
        text.includes("Error fetching repository data: AxiosError: Network Error") ||
        text.includes("Failed to load resource: net::ERR_CONNECTION_CLOSED")
      );
      const knownModelConsoleNoise = name === "model" &&
        text.includes("Failed to load resource: net::ERR_CONNECTION_CLOSED");
      if (knownFlowWorkbenchNoise || knownModelConsoleNoise) {
        ignoredConsole.push(text);
        return;
      }
      if (msg.type() === "error") errors.push(text);
      if (msg.type() === "warning") warns.push(text);
    });
    page.on("pageerror", (err) => errors.push(String(err.message || err)));
    page.on("response", (response) => {
      if (response.status() >= 400) bad.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
    await page.waitForTimeout(name === "workflows" ? 16000 : 900);
    const bodyText = await page.locator("body").innerText().catch(() => "");
    const textLen = bodyText.trim().length;
    const state = name === "workflows"
      ? await page.locator("#workflowRuntimeState").textContent().catch(() => null)
      : null;
    const fallback = name === "workflows"
      ? await page.locator("#workflowFallback.is-visible").count().catch(() => null)
      : null;
    const fallbackTitle = name === "workflows"
      ? await page.locator("#workflowFallbackTitle").textContent().catch(() => null)
      : null;
    results.push({ name, textLen, state, fallback, fallbackTitle, errors, warns, bad, ignoredConsole });
    if (name === "index" && screenshotPath) {
      await page.screenshot({ path: screenshotPath, fullPage: false });
    }
  }
  await browser.close();
  process.stdout.write(JSON.stringify(results));
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
