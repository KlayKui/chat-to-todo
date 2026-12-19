// Run from the repo root with the same Playwright setup as tests/browser.cjs.
// Synthetic personal inbox. No connection to a user's profile or team workspace.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { writeFileSync, mkdtempSync, copyFileSync, mkdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { performance } = require("node:perf_hooks");
const candidate = process.argv.includes("--candidate");
let root = resolve(__dirname, "..");
// The revised rule now ships in docs. Reconstruct the baseline in isolation.
if (!candidate) {
  const tmp = mkdtempSync(resolve(tmpdir(),"relay-evaluation-"));
  mkdirSync(resolve(tmp,"docs"));
  for (const file of ["index.html","app.js","style.css"])
    copyFileSync(resolve(root,"docs",file),resolve(tmp,"docs",file));
  execFileSync("git",["apply","--no-index","--reverse",resolve(__dirname,"owner.patch")],{cwd:tmp});
  root = tmp;
}
const url = pathToFileURL(resolve(root, "docs/index.html")).href;

// A blank or ambiguous message is resolved using a hypothetical follow-up.
// The reference title is the deliverable, without the deadline or addressee.
const cases = [
  ["单人指派","@叶青 明天17:00前提交验收报告","提交验收报告","叶青","1 17:00"],
  ["单人指派","@林桐，后天上午9点核对名单。","核对名单","林桐","2 09:00"],
  ["单人指派","@周宁 请在明天下午3点半前更新排期","更新排期","周宁","1 15:30"],
  ["单人指派","@陈曦 明天 10：15 前同步接口变更","同步接口变更","陈曦","1 10:15"],
  ["本人承接","我来明天中午12点前更新看板","更新看板","我","1 12:00"],
  ["本人承接","我来整理会议纪要，明天下午4点前","整理会议纪要","我","1 16:00"],
  ["本人承接","我来后天 18:00 前发周报","发周报","我","2 18:00"],
  ["本人承接","我来明天上午10点前核实库存。","核实库存","我","1 10:00"],
  ["多人提及","@林桐 @周宁 明天上午9点前汇总预算","汇总预算","周宁","1 09:00"],
  ["多人提及","@陈曦、@叶青 后天12:00前核对合同","核对合同","陈曦","2 12:00"],
  ["多人提及","@周宁 明天 14:00 前发排期给 @林桐","发排期给 @林桐","周宁","1 14:00"],
  ["多人提及","@叶青 @陈曦 谁能明天17:00前确认场地？","确认场地","叶青","1 17:00"],
  ["无明确人选","明天上午11点前更新需求池","更新需求池","周宁","1 11:00"],
  ["无明确人选","后天下午2点前发会议邀请","发会议邀请","叶青","2 14:00"],
  ["无明确人选","麻烦明天 16:00 前整理数据字典。","整理数据字典","林桐","1 16:00"],
  ["无明确人选","明天中午12点前补一版原型","补一版原型","陈曦","1 12:00"],
  ["时间待确认","@陈曦 尽快提交用例","提交用例","陈曦","1 11:00"],
  ["时间待确认","@叶青 明天下午安排回归","安排回归","叶青","1 16:00"],
  ["时间待确认","@林桐 确认嘉宾名单","确认嘉宾名单","林桐","2 10:00"],
  ["时间待确认","@周宁 明天10:00或后天15:00演示方案","演示方案","周宁","2 15:00"],
  ["接收人与执行人","我来明天15:00前把清单发给 @叶青","把清单发给 @叶青","我","1 15:00"],
  ["接收人与执行人","我来明天 11:00 前通知 @林桐","通知 @林桐","我","1 11:00"],
  ["接收人与执行人","我来后天 10:00 前向 @周宁 汇报进度","向 @周宁 汇报进度","我","2 10:00"],
  ["接收人与执行人","我来明天 18:00 前和 @陈曦 核对报价","和 @陈曦 核对报价","我","1 18:00"],
  ["标点与换行","@叶青：明天上午9点半前回传截图","回传截图","叶青","1 09:30"],
  ["标点与换行","@林桐\n后天 15:45 前核对账单","核对账单","林桐","2 15:45"],
  ["标点与换行","@陈曦；明天 13:00 前更新文档","更新文档","陈曦","1 13:00"],
  ["标点与换行","@周宁（负责人） 明天 17:30 前确认发版","确认发版","周宁","1 17:30"],
  ["导入消息","我来明天 14:30 前提交清单","提交清单","叶青","1 14:30",true],
  ["导入消息","@陈曦 后天 16:00 前发复盘","发复盘","陈曦","2 16:00",true],
  ["导入消息","我来后天上午10点前复核样品","复核样品","林桐","2 10:00",true],
  ["导入消息","@周宁 明天晚上8点前交稿","交稿","周宁","1 20:00",true],
];

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
  try {
    const page = await browser.newPage({viewport:{width:1360,height:910}});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const rows = [];
    const at = new Date().toISOString();
    await page.goto(url);
    if (process.argv.includes("--check-owners")) {
      // Additional challenge cases written after freezing the patch.
      // A blank reference asks for confirmation where no single owner is clear.
      const challenges = [
        ["单人提及","请 @陆遥 下班前汇总本周需求","陆遥"],
        ["单人提及","@海宁，报价单由你来复核。","海宁"],
        ["单人提及","安排 @宋晴 负责本次培训","宋晴"],
        ["单人提及","@顾云 请把原型同步到群里","顾云"],
        ["多人提及","@齐安 负责发布，@小满 只需知悉","齐安"],
        ["多人提及","请 @安然 和 @林澈 商量一下，谁来接？",""],
        ["多人提及","@魏晨 牵头，@江月 配合整理材料","魏晨"],
        ["多人提及","@江月 @安然 两位谁能去取件？",""],
        ["提及他人","我来与 @陆遥 对一下清单","我"],
        ["提及他人","我负责把数据同步到 @顾云 的看板","我"],
        ["提及他人","麻烦转交给 @宋晴 一份副本",""],
        ["提及他人","我来跟 @小满 商量明天的议程","我"],
      ];
      for (const [kind,text,expected] of challenges) {
        await page.fill("#message",text);
        await page.click("#send");
        const predicted = await page.inputValue("#owner");
        rows.push({kind,text,expected,predicted});
      }
      assert.deepEqual(errors,[]);
      writeFileSync(resolve(__dirname,candidate?"owners-candidate.json":"owners.json"),
        JSON.stringify({synthetic:true,candidate,at,rows},null,2)+"\n");
      console.table(rows);
      return;
    }
    for (let round=1; round<=2; round++) {
      for (const [i,[kind,text,title,owner,time,imported=false]] of cases.entries()) {
        const [days,hm] = time.split(" ");
        const date = new Date(Date.parse(at)+28800000+Number(days)*86400000);
        const due = date.toISOString().slice(0,10)+"T"+hm;
        for (const mode of (i+round)%2 ? ["手动","预填"] : ["预填","手动"]) {
          // Use one fresh inbox per observation and choose the mode before timing.
          await page.evaluate(msg => {
            localStorage.setItem("relay.personal.v2", JSON.stringify({
              version:2, me:"我",members:["我"],rev:0,
              groups:[{id:"bench",name:"测试收件箱",personal:1,members:["我"],messages:[msg]}],
            }));
          }, {id:"sample",group_id:"bench",author:"我",text,at,imported});
          await page.reload();
          await page.locator(".convert").click();
          await page.locator('[data-mode="'+mode+'"]').click();
          await page.locator("#draft [data-act=cancel]").click();
          const start = performance.now();
          await page.locator(".convert").click();
          const initial = await page.locator("#draft input").evaluateAll(
            inputs => Object.fromEntries(inputs.map(el => [el.id,el.value])));
          if (mode==="手动") assert.deepEqual(initial,{title:"",owner:"",due:""});
          const fields = [];
          for (const [key,value] of Object.entries({title,owner,due})) {
            if (initial[key] !== value) {
              await page.locator("#"+key).fill(value);
              fields.push(key);
            }
          }
          await page.locator("#confirm").click();
          await page.locator(".card").waitFor();
          const ms = +(performance.now()-start).toFixed(3);
          const task = await page.evaluate(() =>
            JSON.parse(localStorage.getItem("relay.personal.v2")).groups[0].messages[0].task);
          assert.deepEqual([task.title,task.owner_id,task.due_at],[title,owner,due+":00+08:00"]);
          rows.push({id:i+1,kind,text,imported,round,mode,initial,target:{title,owner,due},fields,ms});
        }
      }
    }
    assert.deepEqual(errors,[]);
    const summary = {};
    for (const mode of ["手动","预填"]) {
      const group = rows.filter(r => r.mode===mode);
      const unique = group.filter(r => r.round===1);
      for (const row of unique)
        assert.deepEqual(row.initial,group.find(r => r.id===row.id && r.round===2).initial);
      summary[mode] = {
        runs:group.length, meanMs:group.reduce((s,r)=>s+r.ms,0)/group.length,
        cases:unique.length, fields:unique.reduce((s,r)=>s+r.fields.length,0),
        ready:unique.filter(r=>!r.fields.length).length,
        assigned:unique.filter(r=>r.initial.owner).length,
        changed:unique.filter(r=>r.initial.owner && r.fields.includes("owner")).length,
      };
    }
    const result = {synthetic:true,candidate,at,browser:browser.version(),summary,rows};
    writeFileSync(resolve(__dirname,candidate?"candidate.json":"results.json"),JSON.stringify(result,null,2)+"\n");
    console.log(summary);
  } finally { await browser.close(); }
}
run().catch(err=>{console.error(err); process.exitCode=1;});
