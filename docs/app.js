// The hosted demo is session-only. serve.py opts into the loopback SQLite backend.
const $ = (id) => document.getElementById(id);
const api = document.documentElement.dataset.api === "on";
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icons = {
  chat: "M21 12a9 9 0 0 1-13 8l-5 1 1-5a9 9 0 1 1 17-4ZM8 10h8m-8 4h5",
  todo: "M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9M8 12l4 4L21 4",
  stats: "M4 20V10m7 10V4m7 16v-7",
  code: "m7 6-6 6 6 6m10-12 6 6-6 6m-3-16-4 20",
  search: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 6 5 5",
  magic: "m10 3 2.5 7L20 13l-7.5 2.5L10 23l-2.5-7.5L1 13l6.5-3zM20 1v6m-3-3h6",
  reset: "M4 11a8 8 0 1 1 2 7M4 4v7h7",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21c0-8 16-8 16 0",
  time: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM12 6v6l4 2",
  send: "m2 10 20-8-7 20-4-9zM11 13 22 2",
  check: "m4 12 5 5L20 6",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  rocket:
    "M6 14Q11 2 22 2q0 11-12 16l-4-4ZM9 9H5l-3 4 5 1m8 2v4l-4 2-1-5M6 18l-3 3M15 9l1-1",
  up: "m6 15 6-6 6 6",
  back: "m14 5-7 7 7 7",
  close: "m6 6 12 12M18 6 6 18",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m4 5v2",
  pin: "M8 3h8l-1 6 4 5H5l4-5-1-6Zm4 11v7",
};
function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
    icons[name] +
    '"/></svg>'
  );
}
for (const e of document.querySelectorAll("[data-icon]"))
  e.innerHTML = icon(e.dataset.icon);
$("reset").innerHTML = icon("reset");
$("send").innerHTML += icon("send");
$("env").textContent = api ? "本机 API" : "浏览器演示";
const members = ["林夏", "陈默", "周宁", "苏禾"];
const roles = ["产品经理", "测试工程师", "研发负责人", "设计师"];
const statuses = { pending: "待认领", claimed: "进行中", completed: "已完成" };
const tabs = { chat: "消息", todo: "待办", stats: "数据", code: "API" };
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
const stamp = (t = Date.now()) =>
  new Date(t + 28800000).toISOString().slice(0, 16);
const pretty = (s) => s.slice(0, 16).replace("T", " ");
const day = (date, n) =>
  new Date(Date.parse(date.slice(0, 10)) + n * 86400000)
    .toISOString()
    .slice(0, 10);
const avatar = (name) =>
  '<span class="avatar c' +
  (members.indexOf(name) + 1) +
  '">' +
  esc(name.slice(-1)) +
  "</span>";
let groups,
  group,
  selected,
  tab,
  me,
  mode,
  events,
  historyLog,
  draft,
  busy = false,
  timer;
const active = () => groups[group];
const current = () => active().messages.find((m) => m.id === selected);
const all = () =>
  groups.flatMap((g, i) => g.messages.map((m) => ({ g, i, m })));
function init() {
  const t = Date.now();
  const room = (name, symbol, note, rows) => ({
    id: uid(),
    name,
    symbol,
    note,
    messages: rows.map(([author, text], i) => ({
      id: uid(),
      author,
      text,
      at: stamp(t - (rows.length - i) * 120000),
    })),
  });
  groups = [
    room(
      "搜索 3.2 发布群",
      "rocket",
      "发布前逐项确认，测试报告通过后再放量。",
      [
        ["周宁", "搜索联想已经部署到预发环境，今天可以开始回归了。"],
        ["陈默", "收到，安卓和 iOS 两端都会覆盖。"],
        ["周宁", "@陈默 请在明天 17:00 前提交双端回归报告，重点标注阻塞问题。"],
        ["苏禾", "空状态的文案也改了，麻烦再过一遍。"],
      ],
    ),
    room("客户反馈跟进", "chat", "姓名相近或多人被提及时，先确认谁负责。", [
      ["林夏", "客服刚发来了昨天的搜索反馈。"],
      ["周宁", "@苏禾 @陈默 请整理搜索无结果的典型案例，明天中午前给我。"],
    ]),
    room(
      "北邮读书节复盘",
      "book",
      "以北邮 2025 年读书节 AI 绘画设计大赛为背景，以下为模拟对话。",
      [
        ["苏禾", "复盘里加上投稿流程吧，特别是修改作品的步骤。"],
        ["林夏", "@苏禾 请把投稿流程画成一页图，放进复盘文档。"],
      ],
    ),
    room(
      "微信导入",
      "chat",
      "仅粘贴一条已脱敏的消息，不读取微信，不向外发送。",
      [],
    ),
  ];
  group = 0;
  me = members[0];
  events = [];
  historyLog = [];
  tab = "chat";
  mode = "预填";
  $("message").value = "";
  $("search").value = "";
  select(groups[0].messages[2].id, false);
}
function toast(text) {
  clearTimeout(timer);
  $("toast").textContent = text;
  $("toast").className = "show";
  timer = setTimeout(() => ($("toast").className = ""), 3000);
}
function dialog(title, body) {
  $("modal").innerHTML =
    '<div class="row"><h2 id="heading">' +
    title +
    '</h2><button data-act="close" aria-label="关闭">' +
    icon("close") +
    "</button></div>" +
    body;
  $("modal").showModal();
}
function track(event, m, extra = {}) {
  events.push({
    event,
    at: new Date().toISOString(),
    group: active().id,
    message: m.id,
    mode: m.mode || mode,
    ...extra,
  });
}

// Conservative local extraction for the demo. The installed skill uses its host model.
function extract(m) {
  const tagged = [...m.text.matchAll(/@([^\s，,。！!、@]+)/g)].map((a) => a[1]);
  const owner =
    tagged.length === 1 && !/发给@|交给@|给@|转给@/.test(m.text)
      ? tagged[0]
      : !tagged.length && /^我来/.test(m.text) && m.author !== "微信用户"
        ? m.author
        : "";
  const times = [
    ...m.text.matchAll(
      /(今天|明天|后天|\d{4}-\d\d-\d\d)\s*([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/g,
    ),
  ];
  let due = "",
    text = m.text;
  if (times.length === 1) {
    const [raw, when, hour, min] = times[0];
    const offset = ["今天", "明天", "后天"].indexOf(when);
    const date = offset < 0 ? when : day(m.at, offset);
    const candidate = date + "T" + hour.padStart(2, "0") + ":" + min;
    const instant = Date.parse(candidate + ":00+08:00");
    if (instant > Date.now() && stamp(instant) === candidate) {
      due = candidate;
      text = text
        .replace(raw, "§")
        .replace(/(请)?(在|于)?§\s*(之前|以前|前)?[，, ]*/, "");
    }
  }
  text = text
    .replace(/^(@[^\s，,。！!、@]+[\s，,、]*)+/, "")
    .replace(/^(请|我来|麻烦)\s*/, "")
    .replace(/[。！]$/, "")
    .trim();
  return {
    title: text.length <= 128 ? text : "",
    owner: owner.length <= 32 ? owner : "",
    due,
  };
}
function select(id, open = true) {
  selected = id;
  const m = current();
  draft =
    m && !m.task
      ? mode === "预填"
        ? extract(m)
        : { title: "", due: "", owner: "" }
      : null;
  if (m && !m.task) track("open", m);
  $("workspace").className = open && m ? "panel" : "";
  render();
  const el = $("feed").querySelector(".selected");
  if (el) el.scrollIntoView({ block: "nearest" });
}
function openGroup(i, id) {
  active().draft = $("message").value;
  group = i;
  tab = "chat";
  $("message").value = active().draft || "";
  select(
    id || (i === 0 ? active().messages[2] : active().messages.at(-1))?.id,
    Boolean(id),
  );
}
function render() {
  $("nav").innerHTML = Object.entries(tabs)
    .map(
      ([key, value]) =>
        '<button data-tab="' +
        key +
        '" aria-current="' +
        (tab === key) +
        '">' +
        icon(key) +
        value +
        "</button>",
    )
    .join("");
  $("workspace").hidden = tab !== "chat";
  $("detail").hidden = tab === "chat";
  if (tab !== "chat") return detail();
  sidebar();
  feed();
  assistant();
}
function sidebar() {
  const query = $("search").value.trim().toLowerCase();
  $("groups").innerHTML =
    groups
      .map((g, i) => {
        const matches = g.messages.filter((m) =>
          m.text.toLowerCase().includes(query),
        );
        if (!g.name.toLowerCase().includes(query) && !matches.length) return "";
        const last = matches.at(-1) || g.messages.at(-1);
        const count = g.messages.filter(
          (m) => m.task?.status === "pending" && m.task.owner_id === me,
        ).length;
        return (
          '<button class="group ' +
          (group === i ? "active" : "") +
          '" data-group="' +
          i +
          '" data-hit="' +
          (query && matches.length ? last.id : "") +
          '"><span class="tile c' +
          (i + 1) +
          '">' +
          icon(g.symbol) +
          "</span><span><b>" +
          g.name +
          "</b><small>" +
          esc(last ? last.author + "：" + last.text : "粘贴一条微信消息") +
          "</small></span>" +
          (count ? "<em>" + count + "</em>" : "") +
          "</button>"
        );
      })
      .join("") || "<p>没有匹配的消息</p>";
  $("sidehint").innerHTML =
    '<strong>试一试</strong><p>选中一条群消息，确认待办，再切换到负责人视角认领。</p><button data-act="guide">查看体验路径 ' +
    icon("arrow") +
    "</button>";
  $("identity").innerHTML =
    avatar(me) +
    "<div><b>" +
    esc(me) +
    "</b><small>" +
    (roles[members.indexOf(me)] || "临时成员") +
    '</small></div><button data-act="role" aria-label="切换角色">' +
    icon("up") +
    "</button>";
}
function feed() {
  const g = active();
  $("roomhead").innerHTML =
    '<div class="row"><button class="mobile" data-act="list">会话</button><h2>' +
    g.name +
    '</h2><span class="people">' +
    icon("person") +
    " " +
    (group === 3 ? "个人" : members.length) +
    '</span><button data-act="role">' +
    esc(me) +
    ' · 切换</button></div><div class="note">' +
    icon("pin") +
    g.note +
    (group === 2
      ? ' <a target="_blank" rel="noopener" href="https://libportal.bupt.edu.cn/a/zuixingonggao/2025/0401/4848.html">活动来源 ↗</a>'
      : "") +
    "</div>";
  $("feed").innerHTML =
    g.messages
      .map((m) => {
        const t = m.task;
        return (
          '<article class="' +
          (m.id === selected ? "selected" : "") +
          '">' +
          avatar(m.author) +
          '<div class="body"><div class="meta"><b>' +
          esc(m.author) +
          "</b> " +
          (m.author === me ? "（我）" : "") +
          "<time>" +
          pretty(m.at).slice(5) +
          "</time></div>" +
          '<button class="bubble" data-msg="' +
          m.id +
          '">' +
          esc(m.text).replace(/@([^\s，。@]+)/g, "<strong>@$1</strong>") +
          "</button>" +
          (t
            ? '<button data-msg="' +
              m.id +
              '" class="card"><b>' +
              icon("todo") +
              esc(t.title) +
              "</b><small>" +
              esc(t.owner_id) +
              " · " +
              pretty(t.due_at) +
              ' <span class="' +
              t.status +
              '">' +
              statuses[t.status] +
              "</span></small></button>"
            : '<button data-msg="' +
              m.id +
              '" class="convert">' +
              icon("magic") +
              (selected === m.id && innerWidth > 960 ? "已选中" : "转为待办") +
              "</button>") +
          "</div></article>"
        );
      })
      .join("") ||
    '<div class="empty"><h2>把微信消息转成待办</h2><p>仅处理你粘贴的内容，可指定原消息发送时间。</p><button class="primary" data-act="paste">粘贴微信消息</button></div>';
  $("composer").hidden = group === 3;
  $("mentions").innerHTML = members
    .filter((n) => n !== me)
    .map((n) => '<button type="button" data-at="' + n + '">@' + n + "</button>")
    .join("");
}
function assistant() {
  const m = current(),
    t = m?.task;
  const head =
    '<div class="row agenthead"><span class="spark">' +
    icon("magic") +
    '</span><h2>任务助手</h2><button data-act="dismiss" aria-label="收起助手">' +
    icon("close") +
    "</button></div>";
  let html = head;
  if (!m) {
    html +=
      '<div class="empty"><h2>选择群消息</h2><p>点击消息下方的「转为待办」，仅处理选中内容。</p></div>';
  } else if (!t) {
    html +=
      '<div class="switch">' +
      ["预填", "手动"]
        .map(
          (v) =>
            '<button data-mode="' +
            v +
            '" aria-pressed="' +
            (mode === v) +
            '">' +
            (v === "预填" ? "助手预填" : "手动填写") +
            "</button>",
        )
        .join("") +
      "</div>" +
      '<div id="question" aria-live="polite"></div>' +
      '<form id="draft"><label>' +
      icon("todo") +
      '事项<input id="title" maxlength="128" value="' +
      esc(draft.title) +
      '" required placeholder="具体要交付什么？"></label>' +
      "<label>" +
      icon("person") +
      '负责人<input id="owner" maxlength="32" list="members" value="' +
      esc(draft.owner) +
      '" placeholder="输入或选择一位负责人" required autocomplete="off"></label>' +
      '<datalist id="members">' +
      members.map((n) => '<option value="' + n + '">').join("") +
      "</datalist>" +
      "<label>" +
      icon("time") +
      '截止时间 <small>北京时间</small><input id="due" required type="datetime-local" value="' +
      esc(draft.due) +
      '"></label>' +
      '<div class="quick"><button type="button" data-day="1">明天 17:00</button><button type="button" data-day="2">后天 12:00</button></div>' +
      '<p class="privacy">' +
      icon("lock") +
      (api ? "确认后写入本机数据库" : "仅本页保存，刷新后清空") +
      "，不会发送到微信。</p>" +
      '<button class="primary wide" id="confirm">确认创建待办 ' +
      icon("arrow") +
      '</button><button class="wide" type="button" data-act="cancel">取消</button></form>';
  } else {
    const mine = t.owner_id === me,
      done = t.status === "completed";
    html +=
      '<div class="summary"><span class="badge ' +
      t.status +
      '">' +
      statuses[t.status] +
      "</span><h2>" +
      esc(t.title) +
      "</h2><p>" +
      icon("person") +
      esc(t.owner_id) +
      "　" +
      icon("time") +
      pretty(t.due_at) +
      "</p></div>" +
      "<h3>任务进度</h3><ol>" +
      ["创建待办", "负责人认领", "完成任务"]
        .map(
          (s, i) =>
            '<li class="' +
            (i < t.version ? "passed" : "") +
            '">' +
            (i < t.version ? icon("check") : "") +
            s +
            "<small>" +
            (i < t.version
              ? esc(i === 0 ? t.creator_id : t.owner_id)
              : "等待中") +
            "</small></li>",
        )
        .join("") +
      "</ol>" +
      '<p id="notice">' +
      (done
        ? "原消息卡片已更新，团队可在本页查看结果。"
        : mine
          ? "你收到一条来自 " + esc(t.creator_id) + " 的任务提醒。"
          : "当前是 " + esc(me) + " 的视角。切换角色后可模拟负责人处理待办。") +
      "</p>" +
      (done
        ? '<button class="primary wide" data-tab="stats">查看本次数据 ' +
          icon("arrow") +
          "</button>"
        : !mine
          ? '<button class="primary wide" data-act="switch">切换到 ' +
            esc(t.owner_id) +
            " 视角 " +
            icon("arrow") +
            "</button>"
          : '<button class="primary wide" data-act="advance">' +
            (t.status === "pending" ? "认领待办" : "标记完成") +
            " " +
            icon("check") +
            "</button>") +
      '<button class="wide" data-act="copy">复制微信回复</button><button class="wide" data-tab="code">查看 API 记录</button>';
  }
  $("agent").innerHTML = html;
  if (m && !t) {
    $("draft").oninput = update;
    $("draft").onsubmit = createTask;
    update();
  }
}
function update() {
  draft = {
    title: $("title").value,
    owner: $("owner").value,
    due: $("due").value,
  };
  const questions = [];
  if (!draft.title.trim()) questions.push("具体要交付什么");
  if (!draft.owner.trim() || /[@、,，\n]/.test(draft.owner))
    questions.push("由哪一位成员负责");
  if (!draft.due || !(Date.parse(draft.due + ":00+08:00") > Date.now()))
    questions.push("具体在什么时间前完成");
  $("question").textContent = questions.length
    ? questions.join("？") + "？"
    : mode === "预填"
      ? "请核对以下信息，确认后会在原消息下生成任务卡片。"
      : "请核对手动填写的内容。";
  $("question").className = questions.length ? "ask" : "";
  $("confirm").disabled = !!questions.length;
}
async function request(path, body) {
  const response = await fetch(
    "/api/tasks" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败，请查看原卡片");
  return data;
}
function lookup(g, m) {
  return request(
    "?" + new URLSearchParams({ group_id: g.id, message_id: m.id }),
  );
}
async function save(m, action, payload) {
  if (busy) return;
  busy = true;
  $("workspace").inert = true;
  const g = active(),
    old = m.task;
  const path = old ? "/" + old.id + "/" + action : "";
  try {
    let result;
    const time = new Date().toISOString();
    if (api) {
      try {
        result = await request(path, payload);
      } catch (error) {
        const actual = await lookup(g, m).catch(() => null);
        if (!actual || (old && actual.version <= old.version)) throw error;
        m.task = actual;
        toast("已从本机重新读取原卡片，请核对状态");
        render();
        return;
      }
    } else if (!old) {
      const { confirmed, ...values } = payload;
      result = {
        ...values,
        id: uid() + uid(),
        status: "pending",
        version: 1,
        created_at: time,
        claimed_at: null,
        completed_at: null,
      };
    } else {
      const claim = action === "claim";
      result = {
        ...old,
        status: claim ? "claimed" : "completed",
        version: old.version + 1,
        [claim ? "claimed_at" : "completed_at"]: time,
      };
    }
    historyLog.unshift({
      method: "POST",
      path: "/api/tasks" + path,
      body: payload,
      response: result,
    });
    m.task = result;
    if (!old) {
      m.mode = mode;
      track("created", m, {
        owner_edited:
          mode === "预填" &&
          !!extract(m).owner &&
          extract(m).owner !== result.owner_id,
      });
    } else track(action === "claim" ? "claimed" : "completed", m);
    render();
    $("feed").querySelector(".selected")?.scrollIntoView({ block: "nearest" });
    toast(
      !old
        ? "已创建，原消息已关联待办"
        : action === "claim"
          ? "已认领，原卡片已更新"
          : "已完成，原卡片已更新",
    );
  } catch (e) {
    toast(e.message);
  } finally {
    busy = false;
    $("workspace").inert = false;
  }
}
function createTask(e) {
  e.preventDefault();
  update();
  const m = current();
  if (!m || m.task || $("confirm").disabled) return;
  save(m, "create", {
    group_id: active().id,
    message_id: m.id,
    creator_id: me,
    title: draft.title.trim(),
    owner_id: draft.owner.trim(),
    due_at: draft.due + ":00+08:00",
    confirmed: true,
  });
}
function role(name) {
  me = name;
  const m = current();
  if (m?.task?.owner_id === me && m.task.status === "pending")
    track("reminder_viewed", m);
  render();
}
function detail() {
  const tasks = all().filter(({ m }) => m.task);
  const top =
    '<div class="row"><h1>' +
    { todo: "全部待办", stats: "本次体验数据", code: "开放 API" }[tab] +
    '</h1><button data-tab="chat">返回会话 ' +
    icon("arrow") +
    "</button></div>";
  let body = "";
  if (tab === "todo") {
    body =
      "<p>选择待办，回到原消息处理。当前视角为 " +
      esc(me) +
      "。</p>" +
      tasks
        .map(
          ({ g, m, i }) =>
            '<button class="taskrow" data-group="' +
            i +
            '" data-hit="' +
            m.id +
            '"><span class="badge ' +
            m.task.status +
            '">' +
            statuses[m.task.status] +
            "</span><div><b>" +
            esc(m.task.title) +
            "</b><small>" +
            g.name +
            " · " +
            esc(m.task.owner_id) +
            " · " +
            pretty(m.task.due_at) +
            "</small></div>" +
            icon("arrow") +
            "</button>",
        )
        .join("");
    if (!tasks.length)
      body +=
        '<div class="empty">还没有待办，先从一条群消息开始。<button data-tab="chat">去创建 →</button></div>';
  } else if (tab === "stats") {
    body =
      "<p>按消息去重，仅统计本页操作。切换填写方式可体验两条路径，数据不代表线上实验结果。</p>";
    for (const variant of ["预填", "手动"]) {
      const count = (type) =>
        new Set(
          events
            .filter((e) => e.mode === variant && e.event === type)
            .map((e) => e.message),
        ).size;
      const values = ["open", "created", "claimed", "completed"].map(count);
      body +=
        '<div class="report"><h3>' +
        (variant === "预填" ? "助手预填" : "手动填写") +
        '</h3><div class="metrics">' +
        values
          .map((v, i) => {
            const base = values[i === 1 ? 0 : 1];
            return (
              "<div>" +
              ["打开草稿", "成功创建", "负责人认领", "任务完成"][i] +
              "<b>" +
              v +
              "</b><small>" +
              (i === 0
                ? "条消息"
                : base
                  ? Math.round((v / base) * 100) +
                    "% · 占" +
                    (i === 1 ? "打开" : "创建") +
                    "数"
                  : "暂无分母") +
              "</small></div>"
            );
          })
          .join("") +
        "</div></div>";
    }
    const edited = events.filter((e) => e.owner_edited).length;
    body +=
      "<h3>创建率上升，认领率下降，先看什么？</h3><p>① 预填负责人被改了 " +
      edited +
      " 次。先核查多人 @、同名和转述。修改只是排查线索。</p><p>② 有 " +
      new Set(
        events
          .filter((e) => e.event === "reminder_viewed")
          .map((e) => e.message),
      ).size +
      ' 条提醒在负责人视角被查看。正式实验需要区分发送、送达和查看。</p><button class="primary" data-act="export">导出匿名事件 JSON</button> <a target="_blank" rel="noopener" href="https://github.com/KlayKui/chat-to-todo/blob/main/chat-to-todo/references/experiment.md">群组实验方案 ↗</a>';
  } else {
    body =
      "<p>" +
      (api
        ? "本机 HTTP 请求记录，数据写入 SQLite。"
        : "当前为浏览器模拟，以下展示等价请求和响应。使用 python serve.py 可调用本机 HTTP 服务。") +
      '</p><div class="report"><h3>消息与任务</h3><p>同一群的同一条消息只建一份任务。重复请求返回当前状态，卡片按版本更新。</p><code>POST /api/tasks<br>GET /api/tasks?group_id=…&amp;message_id=…<br>POST /api/tasks/{id}/claim<br>POST /api/tasks/{id}/complete</code></div><h3>本次写入记录</h3>' +
      (historyLog
        .map(
          (h, i) =>
            "<details " +
            (!i ? "open" : "") +
            "><summary>" +
            h.method +
            " " +
            esc(h.path) +
            "</summary><pre>" +
            esc(JSON.stringify(h, null, 2)) +
            "</pre></details>",
        )
        .join("") || "<p>创建待办后，可以在这里查看每一步的输入和返回值。</p>");
  }
  $("detail").innerHTML = top + body;
}
function append(text, author, at) {
  const id = uid();
  active().messages.push({ id, text, author, at });
  select(id);
  $("feed").scrollTop = $("feed").scrollHeight;
}
function paste() {
  dialog(
    "从微信导入",
    '<p>只粘贴一条脱敏消息。日期按北京时间解释，填写原消息时间后才能判断“明天”。</p><form id="pasteForm"><label>原消息<textarea id="raw" maxlength="500" required placeholder="@陈默 明天 17:00 前提交回归报告"></textarea></label><label>发送时间<input type="datetime-local" id="sent" required max="' +
      stamp() +
      '"></label><button class="primary wide">生成草稿</button></form>',
  );
  $("pasteForm").onsubmit = (e) => {
    e.preventDefault();
    const text = $("raw").value.trim(),
      at = $("sent").value;
    if (!text) return;
    $("modal").close();
    openGroup(3);
    append(text, "微信用户", at);
  };
}
function guide() {
  dialog(
    "一分钟体验接力",
    '<p>这里是模拟的企业工作区，所有角色都由你扮演。</p><h3>01　从消息创建任务</h3><p>已选中搜索发布群里的回归请求。核对负责人和截止时间，点击「确认创建待办」。</p><h3>02　接收和完成</h3><p>切换到陈默，认领后标记完成。原消息会保留最新进度。</p><h3>03　试试缺少信息的消息</h3><p>打开客户反馈群，观察助手如何处理多人被提及的情况。数据和 API 页会显示本次操作。</p><p>网页用本地规则演示预填。安装 Skill 后由宿主模型理解自然语言。演示不会给真实成员发消息。</p><button class="primary wide" data-act="close">开始体验</button>',
  );
}
$("import").onclick = paste;
$("help").onclick = guide;
$("search").oninput = sidebar;
$("reset").onclick = () =>
  dialog(
    "重新体验？",
    '<p>本页会话和操作记录将重置，不删除本机数据库。</p><button class="primary wide" data-act="reset">重新开始</button>',
  );
$("composer").onsubmit = (e) => {
  e.preventDefault();
  const text = $("message").value.trim();
  if (!text) return;
  $("message").value = "";
  append(text, me, stamp());
};
$("message").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
};
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b || busy) return;
  const d = b.dataset,
    m = current(),
    t = m?.task;
  if (d.tab) {
    tab = d.tab;
    render();
    return;
  }
  if (d.group !== undefined) {
    $("search").value = "";
    openGroup(+d.group, d.hit);
    if (+d.group === 3 && !active().messages.length) paste();
    return;
  }
  if (d.at) {
    $("message").value += "@" + d.at + " ";
    $("message").focus();
    return;
  }
  if (d.msg) return select(d.msg);
  if (d.mode && mode !== d.mode) {
    mode = d.mode;
    select(m.id);
    return;
  }
  if (d.day) {
    $("due").value =
      day(stamp(), +d.day) + (d.day === "1" ? "T17:00" : "T12:00");
    update();
    return;
  }
  if (d.role) {
    $("modal").close();
    role(d.role);
    return;
  }
  switch (d.act) {
    case "list":
      $("workspace").className = "list";
      break;
    case "guide":
      guide();
      break;
    case "paste":
      paste();
      break;
    case "reset":
      $("modal").close();
      init();
      break;
    case "close":
      $("modal").close();
      break;
    case "cancel":
      if (m) track("cancelled", m);
      select(null, false);
      break;
    case "dismiss":
      $("workspace").className = "";
      if (innerWidth > 960) select(null, false);
      break;
    case "switch":
      role(t.owner_id);
      break;
    case "advance":
      if (t.owner_id === me && t.status !== "completed")
        save(m, t.status === "pending" ? "claim" : "complete", {
          actor_id: me,
        });
      break;
    case "role":
      dialog(
        "切换体验角色",
        [
          ...new Set([
            ...members,
            ...all().flatMap((x) => (x.m.task ? [x.m.task.owner_id] : [])),
          ]),
        ]
          .map(
            (n) =>
              '<button class="role wide" data-role="' +
              esc(n) +
              '">' +
              avatar(n) +
              esc(n) +
              " · " +
              (roles[members.indexOf(n)] || "临时成员") +
              (n === me ? " ✓" : "") +
              "</button>",
          )
          .join(""),
      );
      break;
    case "copy": {
      const text =
        "【" +
        statuses[t.status] +
        "】" +
        t.owner_id +
        " · " +
        t.title +
        "｜截止 " +
        pretty(t.due_at) +
        "（北京时间）";
      try {
        await navigator.clipboard.writeText(text);
        toast("已复制，可在微信引用原消息回复");
      } catch {
        dialog("复制回复", "<textarea readonly>" + esc(text) + "</textarea>");
      }
      break;
    }
    case "export": {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(events, null, 2)], {
          type: "application/json",
        }),
      );
      a.download = "relay-events.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  }
});
init();
if (api)
  setInterval(async () => {
    if (busy || document.hidden) return;
    for (const { g, m } of all().filter(
      (x) => x.m.task && x.m.task.status !== "completed",
    )) {
      try {
        const task = await lookup(g, m);
        if (!busy && task.id === m.task.id && task.version > m.task.version) {
          m.task = task;
          if (tab === "chat") {
            feed();
            if (current() === m) assistant();
          } else detail();
        }
      } catch {
        toast("无法刷新本机卡片，请检查服务");
        break;
      }
    }
  }, 5000);
