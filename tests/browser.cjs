// Optional browser acceptance test. Set CHROME_PATH to a local Chromium executable.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  try {
    for (const width of [1360, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 860 } });
      const errors = [];
      page.on("pageerror", (err) => errors.push(err.message));
      page.setDefaultTimeout(3500);
      await page.goto(
        process.env.TEST_URL || pathToFileURL(resolve("docs/index.html")).href,
      );
      const click = (s) => page.locator(s).first().click();
      const act = (s) => click('[data-act="' + s + '"]');
      const compact = width < 700;
      if (!compact && process.env.PREVIEW)
        await page.screenshot({ path: "preview.png" });
      if (compact) await click(".selected .bubble");
      assert.equal(await page.inputValue("#owner"), "陈默");
      assert.match(await page.inputValue("#due"), /T17:00$/);
      await click("#confirm");
      await act("switch");
      await act("advance");
      await page.locator("#agent .claimed").waitFor();
      await act("advance");
      await page.locator("#agent .completed").waitFor();
      assert.match(await page.locator("#agent").innerText(), /已完成/);
      await click("#agent [data-tab=stats]");
      assert.deepEqual(await page.locator(".metrics b").allTextContents(), [
        "1",
        "1",
        "1",
        "1",
        "0",
        "0",
        "0",
        "0",
      ]);
      await click("nav [data-tab=todo]");
      await click(".taskrow");
      await act("dismiss");
      if (compact) await act("list");
      await click('[data-group="1"]');
      if (compact) await click(".selected .bubble");
      assert.equal(await page.inputValue("#owner"), "");
      assert.ok(await page.isDisabled("#confirm"));
      await click('[data-mode="手动"]');
      assert.equal(await page.inputValue("#title"), "");
      await act("cancel");
      if (compact) await act("list");
      await click("#import");
      await page.fill(
        "#raw",
        "@苏禾 明天 17:00 前准备 <img src=x onerror=alert()> 文案",
      );
      await page.fill("#sent", await page.getAttribute("#sent", "max"));
      await click("#pasteForm button");
      assert.equal(await page.inputValue("#owner"), "");
      await click('[data-mode="预填"]');
      assert.equal(await page.inputValue("#owner"), "苏禾");
      assert.equal(await page.locator("img").count(), 0);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
      console.log("passed", width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
