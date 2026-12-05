/**
 * Production/regression browser smoke suite.
 *
 * Requires fixture accounts without MFA and a browser:
 *   E2E_STAFF_EMAIL, E2E_STAFF_PASSWORD
 *   E2E_CUSTOMER_EMAIL, E2E_CUSTOMER_PASSWORD
 * Optional: E2E_BASE_URL (default https://1kdaily.vercel.app),
 *           E2E_BROWSER (path to Chrome/Edge/Chromium)
 *
 * Run: node tools/qa/regression.mjs
 *
 * Read-only: the only writes are the sign-in sessions and the audited report
 * download. No customer, financial or configuration data is changed.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = (process.env.E2E_BASE_URL ?? "https://1kdaily.vercel.app").replace(/\/$/, "");
const STAFF_EMAIL = process.env.E2E_STAFF_EMAIL ?? "";
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD ?? "";
const CUSTOMER_EMAIL = process.env.E2E_CUSTOMER_EMAIL ?? "alice.tests@1kdaily.test";
const CUSTOMER_PASSWORD = process.env.E2E_CUSTOMER_PASSWORD ?? "";
const SCREENSHOTS = ".screens/regression";
mkdirSync(SCREENSHOTS, { recursive: true });

if (!STAFF_EMAIL || !STAFF_PASSWORD || !CUSTOMER_PASSWORD) {
  console.error("Missing E2E_STAFF_EMAIL, E2E_STAFF_PASSWORD or E2E_CUSTOMER_PASSWORD.");
  process.exit(1);
}

function findBrowser() {
  const candidates = [
    process.env.E2E_BROWSER,
    `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1248\\chrome-win64\\chrome.exe`,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    console.error("No Chrome/Edge/Chromium found. Set E2E_BROWSER to an executable path.");
    process.exit(1);
  }
  return found;
}

const results = [];
function check(name, condition, detail = "") {
  results.push(Boolean(condition));
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${condition ? "" : `\n      ${detail}`}`);
}

async function login(page, email, password) {
  await page.goto(`${BASE}/sign-in`, { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('form button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 60000 });
  if (page.url().includes("/mfa")) {
    throw new Error(
      "This fixture account has a verified MFA factor. Remove it or use an account without MFA.",
    );
  }
}

async function assertPage(page, path, label) {
  const response = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("h1", { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(250);
  const status = response?.status() ?? 0;
  const body = (await page.locator("body").innerText()).toLowerCase();
  const heading = await page.locator("h1").first().innerText().catch(() => "");
  const crashed = /application error|internal server error|something went wrong/.test(body);
  const placeholder = /not yet implemented|planned · phase/.test(body);
  check(
    `${label} (${path}) renders`,
    status > 0 && status < 500 && heading.trim().length > 0 && !crashed && !placeholder,
    `status=${status} heading=${heading.slice(0, 80)} crashed=${crashed} placeholder=${placeholder}`,
  );
}

const browser = await chromium.launch({
  executablePath: findBrowser(),
  args: ["--disable-gpu", "--no-sandbox"],
});

try {
  // Public surface and unauthenticated redirects.
  const publicContext = await browser.newContext({ baseURL: BASE });
  const publicPage = await publicContext.newPage();
  publicPage.setDefaultTimeout(60000);

  const home = await publicPage.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const homeBody = (await publicPage.locator("body").innerText()).toLowerCase();
  check("home page renders the brand", (home?.status() ?? 0) === 200 && homeBody.includes("1kdaily"));
  check(
    "security headers are present",
    Boolean(home?.headers()["strict-transport-security"]) &&
      Boolean(home?.headers()["content-security-policy"]) &&
      home?.headers()["x-frame-options"] === "DENY",
    JSON.stringify({
      hsts: home?.headers()["strict-transport-security"],
      csp: Boolean(home?.headers()["content-security-policy"]),
      frame: home?.headers()["x-frame-options"],
    }),
  );

  await publicPage.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await publicPage.waitForURL(/\/sign-in/, { timeout: 30000 });
  check("signed-out /app redirects to sign-in", publicPage.url().includes("/sign-in"));

  await publicContext.close();

  // Customer surface.
  const customerContext = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 1280, height: 1000 },
    acceptDownloads: true,
  });
  const customer = await customerContext.newPage();
  customer.setDefaultTimeout(60000);
  await login(customer, CUSTOMER_EMAIL, CUSTOMER_PASSWORD);

  const customerPages = [
    ["/app", "Customer overview"],
    ["/app/savings", "Customer savings"],
    ["/app/plans", "Customer plans"],
    ["/app/calendar", "Customer calendar"],
    ["/app/withdrawals", "Customer withdrawals"],
    ["/app/eligibility", "Customer eligibility"],
    ["/app/loans", "Customer loans"],
    ["/app/repayments", "Customer repayments"],
    ["/app/transactions", "Customer transactions"],
    ["/app/notifications", "Customer notifications"],
    ["/app/profile", "Customer profile"],
    ["/app/security", "Customer security"],
    ["/app/support", "Customer support"],
  ];
  for (const [path, label] of customerPages) await assertPage(customer, path, label);

  await customer.goto(`${BASE}/admin/users`, { waitUntil: "domcontentloaded" });
  await customer.waitForSelector("h1", { timeout: 45000 }).catch(() => {});
  await customer.waitForTimeout(250);
  const denied = (await customer.locator("body").innerText()).toLowerCase();
  check(
    "a customer cannot read the staff directory",
    denied.includes("restricted") || denied.includes("permission"),
    denied.slice(0, 160),
  );

  await customer.setViewportSize({ width: 390, height: 844 });
  await customer.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  const overflow = await customer.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  check("customer dashboard has no horizontal overflow at 390px", !overflow);
  await customer.screenshot({ path: `${SCREENSHOTS}/customer-mobile.png`, fullPage: true });
  await customerContext.close();

  // Staff surface.
  const staffContext = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 1280, height: 1000 },
    acceptDownloads: true,
  });
  const staff = await staffContext.newPage();
  staff.setDefaultTimeout(60000);
  await login(staff, STAFF_EMAIL, STAFF_PASSWORD);

  const staffPages = [
    ["/admin", "Admin dashboard"],
    ["/admin/kyc", "Admin verification"],
    ["/admin/users", "Admin customers"],
    ["/admin/savings", "Admin savings"],
    ["/admin/loans", "Admin loans"],
    ["/admin/withdrawals", "Admin withdrawals"],
    ["/admin/finance", "Admin finance"],
    ["/admin/risk", "Admin risk"],
    ["/admin/reports", "Admin reports"],
    ["/admin/settings", "Admin settings"],
    ["/admin/settings/risk", "Admin risk policy"],
    ["/admin/products", "Admin products"],
    ["/admin/support", "Admin support"],
  ];
  for (const [path, label] of staffPages) await assertPage(staff, path, label);

  await staff.goto(`${BASE}/admin/reports`, { waitUntil: "domcontentloaded" });
  await staff.waitForSelector("text=Download CSV", { timeout: 40000 });
  const [download] = await Promise.all([
    staff.waitForEvent("download", { timeout: 60000 }),
    staff.getByRole("link", { name: /Download CSV/i }).first().click(),
  ]);
  const filePath = await download.path();
  const csv = readFileSync(filePath, "utf8");
  const header = csv.split(/\r?\n/)[0] ?? "";
  check(
    "a staff report downloads as CSV",
    download.suggestedFilename().endsWith(".csv") && header.toLowerCase().includes("customer email"),
    `${download.suggestedFilename()} ${header.slice(0, 120)}`,
  );

  await staffContext.close();
} finally {
  await browser.close();
}

const failed = results.filter((result) => !result).length;
console.log(`\n${results.length - failed}/${results.length} passed.`);
process.exitCode = failed === 0 ? 0 : 1;
