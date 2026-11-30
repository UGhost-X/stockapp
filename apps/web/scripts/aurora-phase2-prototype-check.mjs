import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import path from "node:path";

const root = "D:/project/stockapp/ui-prototypes";
const fileUrl = (name) => pathToFileURL(path.join(root, name)).href;
const edgePath = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({ executablePath: edgePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });

try {
  await page.goto(fileUrl("index.html"), { waitUntil: "networkidle" });
  assert.equal(await page.locator("#aurora-pages .proto").count(), 3);

  await page.goto(fileUrl("aurora-market-center.html") + "?board=BK1152", { waitUntil: "networkidle" });
  assert.match((await page.locator("#selectedBoardBanner").textContent()) || "", /高带宽内存/);

  await page.goto(fileUrl("aurora-market-center.html"), { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "行情中心" }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll("#miniHeatmap .heat-tile").length > 10);
  assert.ok(await page.locator("#miniHeatmap .heat-tile").count() > 10);
  await page.locator("#miniHeatmap .heat-tile").first().click();
  await page.locator("#selectedBoardBanner.show").waitFor();
  await page.getByRole("button", { name: "沪市", exact: true }).click();
  assert.ok(await page.locator("#marketTable tbody tr").count() > 0);
  await page.getByRole("searchbox", { name: "全局搜索" }).focus();
  await page.locator(".command-panel").waitFor({ state: "visible" });
  await page.locator(".command-search input").fill("紫金");
  assert.ok(await page.locator(".command-item").count() > 0);
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(root, "screenshots", "phase2-market-center.png"), fullPage: true });

  await page.goto(fileUrl("aurora-sector-heatmap.html"), { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "板块热力图" }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll("#fullHeatmap .heat-tile").length > 15);
  await page.locator("#typeTabs [data-type=concept]").click();
  await page.waitForTimeout(250);
  assert.ok(await page.locator("#fullHeatmap .heat-tile").count() > 10);
  await page.locator('#fullHeatmap .heat-tile[data-code="BK1152"]').click();
  await page.waitForTimeout(200);
  assert.ok((await page.locator("#selectedBoard").textContent())?.trim().length > 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(root, "screenshots", "phase2-sector-heatmap.png"), fullPage: true });

  await page.goto(fileUrl("aurora-stock-research.html"), { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "东山精密" }).waitFor();
  assert.equal(await page.locator("#stockPrice").textContent(), "79.77");
  assert.ok(await page.locator("#priceChart path").count() > 0);
  await page.locator("#periodTabs [data-period=day]").click();
  await page.waitForTimeout(150);
  await page.locator("#priceChart").hover({ position: { x: 500, y: 170 } });
  await page.locator("#chartTooltip").waitFor({ state: "visible" });
  assert.match((await page.locator("#chartTooltip").textContent()) || "", /开/);
  await page.locator("#researchTabs [data-tab=company]").click();
  assert.ok((await page.locator("#tab-company").textContent())?.includes("苏州东山精密"));
  await page.locator("#researchTabs [data-tab=notes]").click();
  await page.locator("#noteEditor").fill("关注光模块与 PCB 需求持续性；跟踪毛利率和海外客户资本开支。");
  await page.locator("#saveNote").click();
  assert.ok((await page.locator(".toast").textContent())?.includes("研究笔记"));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(root, "screenshots", "phase2-stock-research.png"), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(fileUrl("aurora-market-center.html"), { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#miniHeatmap .heat-tile").length > 5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 2, `mobile overflow ${overflow}`);
  await page.screenshot({ path: path.join(root, "screenshots", "phase2-market-center-mobile.png"), fullPage: true });

  assert.deepEqual(errors, []);
  console.log("PASS: Phase 2 Aurora prototypes");
} finally {
  await browser.close();
}
