import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const edgePath = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const baseUrl = process.env.WEB_URL || "http://localhost:3100";
const browser = await chromium.launch({ executablePath: edgePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1710, height: 1250 } });
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });

try {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.getByText("市场脉搏", { exact: true }).waitFor();
  assert.equal(await page.locator(".p2-shell").count(), 1);
  assert.equal(await page.locator(".sidebar").count(), 0);
  assert.match(await page.title(), /星图终端/);
  assert.equal(await page.locator(".index-value strong").textContent(), "94.2%");
  await page.locator(".chart-svg").hover({ position: { x: 420, y: 100 } });
  await page.locator(".chart-tooltip").waitFor({ state: "visible" });
  assert.match((await page.locator(".chart-tooltip").textContent()) || "", /上涨/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "apps/web/screenshots/dashboard.png", fullPage: true });

  await page.goto(`${baseUrl}/market`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "行情中心", exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".p2-nested-sector").length > 5);
  assert.ok(await page.locator(".p2-nested-member").count() > 20);
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/v1/market/sectors/nested") && response.url().includes("type=concept")),
    page.getByRole("button", { name: "概念", exact: true }).first().click(),
  ]);
  await page.waitForFunction(() => document.querySelectorAll(".p2-nested-sector").length > 5);
  await page.locator(".p2-nested-sector-head").first().click();
  await page.locator(".p2-board-banner").waitFor({ state: "visible" });
  assert.match((await page.locator(".p2-heatmap-card .p2-card-title").textContent()) || "", /板块热力图/);
  const marketFilter = page.getByPlaceholder("筛选股票 / 代码 / 行业");
  await marketFilter.fill("东山精密");
  await page.waitForTimeout(400);
  assert.match((await page.locator(".p2-data-table tbody").textContent()) || "", /东山精密/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: "apps/web/screenshots/phase2-market-center-next.png", fullPage: true });

  await page.goto(`${baseUrl}/stocks/002384`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "东山精密", exact: true }).first().waitFor();
  assert.equal(await page.locator(".p2-quote-price").textContent(), "79.77");
  assert.ok(await page.locator(".p2-chart-svg path").count() > 0);
  await page.getByRole("button", { name: "日 K", exact: true }).click();
  await page.waitForFunction(() => (document.querySelector(".p2-chart-note")?.textContent || "").includes("3829"));
  await page.getByRole("button", { name: "全量", exact: true }).click();
  await page.locator(".p2-ma-settings summary").click();
  await page.locator(".p2-ma-popover input").first().fill("7");
  assert.match((await page.locator(".p2-chart-legend").textContent()) || "", /MA7/);
  await page.waitForTimeout(300);
  const zoomLabel = page.locator(".p2-chart-zoom-controls span");
  assert.equal((await zoomLabel.textContent())?.trim(), "3829 / 3829");
  await page.locator(".p2-chart-svg").hover({ position: { x: 510, y: 170 } });
  await page.mouse.wheel(0, -720);
  await page.waitForTimeout(250);
  const zoomedCount = Number(((await zoomLabel.textContent()) || "0 / 0").split("/")[0].trim());
  assert.ok(zoomedCount > 20 && zoomedCount < 3829, `zoom count ${zoomedCount}`);
  const startBeforePan = await page.locator("[data-chart-start]").textContent();
  const chartBox = await page.locator(".p2-chart-svg").boundingBox();
  assert.ok(chartBox);
  await page.mouse.move(chartBox.x + chartBox.width * 0.6, chartBox.y + 150);
  await page.mouse.down();
  await page.mouse.move(chartBox.x + chartBox.width * 0.32, chartBox.y + 150, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const startAfterPan = await page.locator("[data-chart-start]").textContent();
  assert.notEqual(startAfterPan, startBeforePan);
  await page.getByRole("button", { name: "重置", exact: true }).click();
  assert.equal((await zoomLabel.textContent())?.trim(), "3829 / 3829");
  await page.locator(".p2-chart-svg").hover({ position: { x: 520, y: 170 } });
  await page.locator(".p2-chart-tip").waitFor({ state: "visible" });
  assert.match((await page.locator(".p2-chart-tip").textContent()) || "", /开/);
  await page.getByRole("button", { name: "公司概况", exact: true }).click();
  assert.match((await page.locator(".p2-tab-panel.active .p2-company-copy").first().textContent()) || "", /苏州东山精密/);
  await page.getByRole("button", { name: "研究笔记", exact: true }).click();
  await page.locator(".p2-note-editor").fill("正式改造验证：关注 PCB、光模块与海外客户资本开支。");
  await page.getByRole("button", { name: "保存笔记", exact: true }).click();
  assert.match((await page.locator(".p2-toast").textContent()) || "", /保存/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: "apps/web/screenshots/phase2-stock-research-next.png", fullPage: true });

  await page.goto(`${baseUrl}/sectors`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "板块热力图", exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".p2-nested-sector").length > 5);
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/v1/market/sectors/nested") && response.url().includes("type=concept")),
    page.getByRole("button", { name: "概念", exact: true }).first().click(),
  ]);
  await page.waitForFunction(() => document.querySelectorAll(".p2-nested-sector").length > 5);
  assert.ok(await page.locator(".p2-nested-member").count() > 20);
  await page.locator(".p2-nested-sector-head").first().click();
  await page.waitForTimeout(300);
  assert.match((await page.locator(".p2-grid-heatmap .p2-card-title").first().textContent()) || "", /全市场板块地图/);
  assert.ok((await page.locator(".p2-members").textContent())?.trim().length > 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.screenshot({ path: "apps/web/screenshots/phase2-sector-heatmap-next.png", fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/market`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "行情中心", exact: true }).waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 2, `mobile horizontal overflow: ${overflow}px`);
  await page.screenshot({ path: "apps/web/screenshots/phase2-market-center-next-mobile.png", fullPage: true });

  assert.deepEqual(errors, []);
  console.log("PASS: Aurora independent pages E2E");
} finally {
  await browser.close();
}
