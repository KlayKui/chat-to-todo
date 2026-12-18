const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const { spawn } = require("node:child_process"),
  { once } = require("node:events");
const { mkdtempSync } = require("node:fs"),
  { tmpdir } = require("node:os");
const { join, resolve } = require("node:path"),
  { pathToFileURL } = require("node:url");
const { createInterface } = require("node:readline");
const errors = [];
async function page(browser, url, width = 1360) {
  const p = await browser.newPage({ viewport: { width, height: 910 } });
  p.setDefaultTimeout(9000);
  p.on("pageerror", (err) => {
    errors.push(err.message);
    console.error(err);
  });
  await p.goto(url);
  return p;
}
const local = pathToFileURL(resolve("docs/index.html")).href;
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
  });
  const dir = mkdtempSync(join(tmpdir(), "workspace-"));
  const server = spawn(
    process.env.PYTHON || "python",
    ["-X", "utf8", "serve.py", "--db", join(dir, "test.db"), "--port", "0"],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  try {
    const lines = createInterface({ input: server.stdout })[
      Symbol.asyncIterator
    ]();
    const admin = (await lines.next()).value.split(" ").at(-1);
    const url = (await lines.next()).value;
    const act = (p, a) =>
      p
        .locator('[data-act="' + a + '"]')
        .first()
        .click();

    for (const width of [1360, 390]) {
      const p = await page(browser, local, width);
      await p.click("#message");
      await p.fill("#message", "@小陈 明天下午3点前核对清单");
      await p.click("#send");
      if (width < 700) await p.locator(".bubble").first().click();
      assert.equal(await p.inputValue("#owner"), "小陈");
      assert.match(await p.inputValue("#due"), /T15:00$/);
      await p.click("#confirm");
      await p.reload();
      await p.locator(".card").first().click();
      await act(p, "advance");
      await act(p, "advance");
      await p.reload();
      await p.waitForSelector(".card .completed");
      await p.click("#roomhead [data-act=paste]");
      await p.fill("#raw", "@李明 @钱飞 谁负责？");
      await p.fill("#sent", await p.getAttribute("#sent", "max"));
      await p.click("#pasteForm button");
      assert.equal(await p.inputValue("#owner"), "");
      assert.ok(await p.isDisabled("#confirm"));
      await act(p, "cancel");
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.close();
    }
    const a = await page(browser, url);
    const login = async (p, c) => {
      await p.fill("#code", c);
      await p.click("#login button");
      await p.waitForSelector("#message");
    };
    await login(a, admin);
    await a.click("#account");
    await a.fill("#memberName", "叶青");
    await a.click("#memberForm button");
    const code = await a.inputValue("#issuedCode");
    await act(a, "close");
    await a.click("#newRoom");
    await a.fill("#roomName", "客户端发布");
    await a.check("input[name=member]");
    await a.click("#newGroup button");
    await a.getByRole("heading", { name: "客户端发布" }).waitFor();
    const b = await page(browser, url);
    await login(b, code);
    await b.locator('[data-group="1"]').click();
    for (const msg of [
      "安卓端已修复，今天安排回归。",
      "@叶青 明天 17:00 前提交双端验收报告，标记阻塞问题。",
    ]) {
      await a.fill("#message", msg);
      await a.click("#send");
      await b.locator(".bubble").filter({ hasText: msg }).waitFor();
    }
    await b.locator(".bubble").last().waitFor();
    await a.locator(".bubble").last().click();
    await a.click("#confirm");
    await b.waitForSelector(".card");
    await b.locator(".card").click();
    if (process.env.PREVIEW) await b.screenshot({ path: "preview.png" });
    await act(b, "advance");
    await b.waitForSelector("#agent .claimed");
    await act(b, "advance");
    await a.waitForSelector(".card .completed");
    await b.reload();
    await b.waitForSelector(".card .completed");
    assert.deepEqual(errors, []);
    console.log("Browser tests passed");
  } finally {
    server.kill();
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
