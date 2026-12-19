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
$("send").innerHTML += icon("send");
$("env").textContent = api ? "团队工作区" : "此浏览器保存";
const KEY = "relay.personal.v2";
const statuses = { pending: "待认领", claimed: "进行中", completed: "已完成" };
const tabs = { chat: "消息", todo: "待办", stats: "统计" };
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
const stamp = (t = Date.now()) =>
  new Date(t + 28800000).toISOString().slice(0, 16);
const pretty = (s) => stamp(Date.parse(s)).replace("T", " ");
const day = (date, n) =>
  new Date(Date.parse(date.slice(0, 10)) + n * 86400000)
    .toISOString()
    .slice(0, 10);
const avatar = (name) =>
  '<span class="avatar c' +
  (1 + (name.charCodeAt(0) % 4)) +
  '">' +
  esc(name.slice(-1)) +
  "</span>";
const overdue = (t) =>
  t.status !== "completed" && Date.parse(t.due_at) < Date.now();
const taskLabel = (t) => statuses[t.status] + (overdue(t) ? " · 已逾期" : "");
let groups = [],
  group = 0,
  selected = null,
  tab = "chat",
  me = "我",
  members = ["我"],
  disabled = [],
  mode = "预填",
  draft,
  busy = false,
  timer,
  rev = 0,
  filter = "open",
  online = false,
  revisionAtLoad = null;
const active = () => groups[group];
const current = () => active()?.messages.find((m) => m.id === selected);
const all = () =>
  groups.flatMap((g, i) => g.messages.map((m) => ({ g, i, m })));
const drafts = new Map();
const pendingKey = "relay.selected.room";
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

function showError(err) {
  const message = err.message || String(err);
  if ($("modal").open) {
    let p = $("problem");
    if (!p) {
      p = document.createElement("p");
      p.id = "problem";
      p.setAttribute("role", "alert");
      $("modal").append(p);
    }
    p.textContent = message;
  } else toast(message);
}
async function request(path, body) {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const data = await res.json();
  if (res.status === 401 && path !== "login") {
    online = false;
    login();
    throw new Error("请登录工作区");
  }
  if (!res.ok) throw new Error(data.error || "请求失败");
  return data;
}
function login() {
  $("workspace").hidden = $("detail").hidden = true;
  $("nav").innerHTML = "";
  dialog(
    "登录接力",
    '<p>输入管理员提供的个人登录码。首次启动时，管理员登录码显示在服务终端。</p><form id="login"><input type="password" id="code" aria-label="登录码" autocomplete="current-password" required><button class="primary wide">登录</button></form>',
  );
  $("modal").querySelector("[data-act=close]").hidden = true;
  $("login").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await request("login", { code: $("code").value });
      $("modal").close();
      location.reload();
    } catch (err) {
      showError(err);
    }
  };
}
$("modal").oncancel = (e) => {
  if (api && !online) e.preventDefault();
};
function setState(s) {
  const before = active()?.id || sessionStorage.getItem(pendingKey);
  const oldTask = current()?.task;
  me = s.me;
  members = s.members;
  disabled = s.disabled || [];
  groups = s.groups;
  rev = s.rev;
  group = Math.max(
    0,
    groups.findIndex((g) => g.id === before),
  );
  if (!current()) selected = null;
  else if (oldTask && !current().task) draft = extract(current());
}
function readLocal() {
  revisionAtLoad = localStorage.getItem(KEY);
  const s = revisionAtLoad
    ? JSON.parse(revisionAtLoad)
    : {
        me: "我",
        members: ["我"],
        rev: 0,
        groups: [
          {
            id: uid(),
            name: "我的收件箱",
            personal: 1,
            members: ["我"],
            messages: [],
          },
        ],
      };
  setState(s);
}
function storeLocal() {
  if (localStorage.getItem(KEY) !== revisionAtLoad)
    throw new Error("其他标签页已修改，请刷新后重试");
  const raw = JSON.stringify({ version: 2, me, members, rev: rev + 1, groups });
  localStorage.setItem(KEY, raw);
  revisionAtLoad = raw;
  rev++;
}
async function refresh(force = false) {
  const s = await request("state" + (force ? "" : "?since=" + rev));
  if (!s.groups || (!force && (busy || s.rev <= rev))) return;
  const bottom =
    $("feed").scrollHeight - $("feed").scrollTop - $("feed").clientHeight < 70;
  const prev = current()?.task?.id;
  const known = new Set(all().map(({ m }) => m.task?.id));
  setState(s);
  if (
    !force &&
    all().some(({ m }) => m.task?.owner_id === me && !known.has(m.task.id))
  )
    toast("有新任务分配给你，请查看待办");
  online = true;
  if (!force && tab === "chat") {
    sidebar();
    feed();
    if (prev !== current()?.task?.id || current()?.task) assistant();
  } else render();
  if (bottom || force) $("feed").scrollTop = $("feed").scrollHeight;
}
async function mutate(path, body, local) {
  if (busy) throw new Error("处理中，请稍后");
  busy = true;
  $("workspace").inert = true;
  try {
    if (api) {
      const result = await request(path, body);
      await refresh(true);
      return result;
    }
    const backup = structuredClone(groups);
    try {
      const result = local();
      storeLocal();
      return result;
    } catch (e) {
      groups = backup;
      throw e;
    }
  } finally {
    busy = false;
    $("workspace").inert = false;
  }
}
function extract(m) {
  const tagged = [...m.text.matchAll(/@([^\s，,。！!、@：:；;]+)/g)].map(
    (a) => a[1].replace(/(?:（负责人）|\(负责人\))$/, ""),
  );
  const self = /^我来/.test(m.text);
  const recipient = /(?:给|抄送|通知|向|和|与)\s*@/.test(m.text);
  let owner = "";
  if (self) {
    // An imported first-person statement cannot identify the original author.
    if (!m.imported && (!tagged.length || (tagged.length === 1 && recipient)))
      owner = m.author;
  } else if (tagged.length === 1 && !recipient) {
    owner = tagged[0];
  }
  const times = [
    ...m.text.matchAll(
      /(今天|明天|后天|\d{4}-\d\d-\d\d)\s*(上午|下午|晚上|中午)?\s*([01]?\d|2[0-3])(?:[:：]([0-5]\d)|点(半|[0-5]?\d分?)?)(?!\d)/g,
    ),
  ];
  let due = "",
    text = m.text;
  if (times.length === 1) {
    const [raw, when, period, hour, mm, mins] = times[0];
    const offset = ["今天", "明天", "后天"].indexOf(when);
    const date = offset < 0 ? when : day(stamp(Date.parse(m.at)), offset);
    let h = +hour;
    if (period && period !== "上午" && h < 12) h += 12;
    const min =
      mm ||
      (mins === "半" ? "30" : (mins || "0").replace("分", "").padStart(2, "0"));
    const candidate = date + "T" + String(h).padStart(2, "0") + ":" + min;
    const instant = Date.parse(candidate + ":00+08:00");
    if (instant > Date.now() && stamp(instant) === candidate) {
      due = candidate;
      text = text
        .replace(raw, "§")
        .replace(/(请)?(在|于)?§\s*(之前|以前|前)?[，, ]*/, "");
    }
  }
  text = text
    .replace(/^(@[^\s，,。！!、@：:；;]+[\s，,、：:；;]*)+/, "")
    .replace(/^(请|我来|麻烦)\s*/, "")
    .replace(/[。！]$/, "")
    .trim();
  return {
    title: text.length <= 128 ? text : "",
    owner:
      owner.length <= 32 && (!api || active().members.includes(owner))
        ? owner
        : "",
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
  $("workspace").className = open && m ? "panel" : "";
  render();
  const el = $("feed").querySelector(".selected");
  if (el) el.scrollIntoView({ block: "nearest" });
}
function openGroup(i, id) {
  drafts.set(active().id, $("message").value);
  group = i;
  tab = "chat";
  sessionStorage.setItem(pendingKey, active().id);
  $("message").value = drafts.get(active().id) || "";
  select(id || null, !!id);
  if (!id) $("feed").scrollTop = $("feed").scrollHeight;
}
function render() {
  $("nav").innerHTML = Object.entries({
    ...tabs,
    todo:
      "待办" +
      (all().filter(
        (x) => x.m.task?.owner_id === me && x.m.task.status !== "completed",
      ).length || ""),
  })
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
          icon(g.personal ? "lock" : "chat") +
          "</span><span><b>" +
          esc(g.name) +
          "</b><small>" +
          esc(last ? last.author + "：" + last.text : "暂无消息") +
          "</small></span>" +
          (count ? "<em>" + count + "</em>" : "") +
          "</button>"
        );
      })
      .join("") || "<p>没有匹配的消息</p>";
  const mine = all().filter(
    (x) => x.m.task?.status === "pending" && (!api || x.m.task.owner_id === me),
  );
  $("sidehint").innerHTML =
    "<strong>" +
    (mine.length ? mine.length + " 项待认领" : "消息转待办") +
    "</strong><p>" +
    (api
      ? "消息仅向本会话成员公开。个人收件箱只对自己可见。"
      : "内容只保存在这个浏览器。定期导出备份，避免清除网站数据后丢失。") +
    '</p><button data-act="paste">从微信粘贴 ' +
    icon("arrow") +
    "</button>";
  $("identity").innerHTML =
    avatar(me) +
    "<div><b>" +
    esc(me) +
    "</b><small>" +
    (api ? "团队账号" : "个人工作区") +
    '</small></div><button data-act="account">管理</button>';
}
function feed() {
  const g = active();
  $("roomhead").innerHTML =
    '<div class="row"><button class="mobile" data-act="list">会话</button><h2>' +
    esc(g.name) +
    '</h2><button data-act="paste">' +
    (api && !g.personal ? "导入到群" : "导入消息") +
    '</button></div><div class="note">' +
    icon("pin") +
    esc(
      api
        ? g.personal
          ? "仅自己可见"
          : g.members.join("、")
        : "输入或导入一条消息，选中后确认事项、负责人和时间。",
    ) +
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
          (m.imported ? " · 导入" : m.author === me ? "（我）" : "") +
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
              taskLabel(t) +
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
    '<div class="empty"><h2>' +
      (g.personal ? "收下需要跟进的消息" : "开始一段会话") +
      '</h2><p>可以先粘贴一条微信消息，或在下方输入内容。选中消息后，助手会提取任务并追问缺项。</p><button class="primary" data-act="paste">粘贴消息</button> <button data-act="room">新建会话</button></div>';
  $("mentions").innerHTML = g.members
    .filter((n) => n !== me && members.includes(n))
    .slice(0, 4)
    .map(
      (n) =>
        '<button type="button" data-at="' +
        esc(n) +
        '">@' +
        esc(n) +
        "</button>",
    )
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
      '<div class="empty"><h2>从消息开始</h2><p>点击消息下方的「转为待办」，只有你确认后才会创建。</p><button data-tab="todo">查看未完成待办 →</button></div>';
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
      active()
        .members.filter((n) => members.includes(n))
        .map((n) => '<option value="' + esc(n) + '">')
        .join("") +
      "</datalist>" +
      "<label>" +
      icon("time") +
      '截止时间 <small>北京时间</small><input id="due" required type="datetime-local" value="' +
      esc(draft.due) +
      '"></label>' +
      '<div class="quick"><button type="button" data-day="1">明天 17:00</button><button type="button" data-day="2">后天 12:00</button></div>' +
      '<p class="privacy">' +
      icon("lock") +
      (api ? "确认后写入当前会话" : "仅在此浏览器保存") +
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
      taskLabel(t) +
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
        ? "已完成 · " + pretty(t.completed_at)
        : api
          ? mine
            ? "请处理分配给你的任务。"
            : "等待 " + esc(t.owner_id) + " 更新进度。"
          : "个人台账，按实际进度记录认领和完成。") +
      "</p>" +
      (!done && (!api || mine)
        ? '<button class="primary wide" data-act="advance">' +
          (t.status === "pending"
            ? api
              ? "认领待办"
              : "记录已认领"
            : "标记完成") +
          "</button>"
        : "") +
      '<button class="wide" data-act="copy">复制进度到微信</button><button class="wide" data-act="calendar">导出日历提醒 (.ics)</button>' +
      (t.status === "pending" && t.creator_id === me
        ? '<button class="wide" data-act="withdraw">撤销未认领任务</button>'
        : "");
  }
  if (m && api)
    html += '<button class="wide" data-act="skill">复制给 Codex Skill</button>';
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
  else if (
    api &&
    (!active().members.includes(draft.owner.trim()) ||
      !members.includes(draft.owner.trim()))
  )
    questions.push("请选择本会话的有效成员");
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
function createTask(e) {
  e.preventDefault();
  update();
  if (!$("confirm").disabled) save("create").catch(showError);
}
async function save(action) {
  const m = current(),
    t = m.task;
  const at = new Date().toISOString();
  const body = t
    ? {}
    : {
        group_id: active().id,
        message_id: m.id,
        confirmed: true,
        title: draft.title.trim(),
        owner_id: draft.owner.trim(),
        due_at: draft.due + ":00+08:00",
      };
  await mutate(t ? "tasks/" + t.id + "/" + action : "tasks", body, () => {
    if (action === "cancel") m.task = null;
    else if (!t) {
      const { confirmed, ...fields } = body;
      m.task = {
        ...fields,
        id: uid(),
        creator_id: me,
        status: "pending",
        version: 1,
        created_at: at,
      };
    } else if (action === "claim")
      Object.assign(t, { status: "claimed", version: 2, claimed_at: at });
    else
      Object.assign(t, { status: "completed", version: 3, completed_at: at });
  });
  select(m.id);
  toast(action === "cancel" ? "待办已撤销，原消息保留" : "已保存到原消息");
}
function download(name, content, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function calendar(t) {
  const utc = (d) =>
    new Date(d).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const value = t.title
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/([;,])/g, "\\$1");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Relay//CN",
    "BEGIN:VEVENT",
    "UID:" + t.id + "@relay.local",
    "DTSTAMP:" + utc(Date.now()),
    "DTSTART:" + utc(t.due_at),
    "DURATION:PT15M",
    "SUMMARY:" + value,
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Relay",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  download("relay.ics", lines.join("\r\n"), "text/calendar");
}
function detail() {
  const tasks = all()
    .filter((x) => x.m.task)
    .sort((a, b) => Date.parse(a.m.task.due_at) - Date.parse(b.m.task.due_at));
  const top =
    '<div class="row"><h1>' +
    (tab === "todo" ? "待办清单" : "协作统计") +
    '</h1><button data-tab="chat">返回消息 →</button></div>';
  let body = "";
  if (tab === "todo") {
    const filters = {
      open: "未完成",
      pending: "待认领",
      overdue: "逾期",
      completed: "已完成",
      all: "全部",
    };
    if (api) filters.mine = "分配给我";
    const shown = tasks.filter(
      ({ m }) =>
        filter === "all" ||
        (filter === "open" && m.task.status !== "completed") ||
        (filter === "overdue" && overdue(m.task)) ||
        (filter === "mine" && m.task.owner_id === me) ||
        filter === m.task.status,
    );
    body =
      '<div class="filters">' +
      Object.entries(filters)
        .map(
          ([k, n]) =>
            '<button data-filter="' +
            k +
            '" class="' +
            (filter === k ? "primary" : "") +
            '">' +
            n +
            "</button>",
        )
        .join("") +
      "</div>" +
      shown
        .map(
          ({ m, g, i }) =>
            '<button class="taskrow" data-group="' +
            i +
            '" data-hit="' +
            m.id +
            '"><span class="badge ' +
            m.task.status +
            '">' +
            taskLabel(m.task) +
            "</span><div><b>" +
            esc(m.task.title) +
            "</b><small>" +
            esc(g.name) +
            " · " +
            esc(m.task.owner_id) +
            " · " +
            pretty(m.task.due_at) +
            "</small></div>" +
            icon("arrow") +
            "</button>",
        )
        .join("");
    if (!shown.length)
      body +=
        '<div class="empty">没有符合条件的待办。<button data-tab="chat">返回会话</button></div>';
  } else {
    const created = tasks.length,
      claimed = tasks.filter((x) => x.m.task.claimed_at).length,
      done = tasks.filter((x) => x.m.task.completed_at).length;
    body =
      '<p>当前账号可见的全部任务。认领数含已完成任务，撤销的任务不计入。</p><div class="report metrics">' +
      [created, claimed, done, tasks.filter((x) => overdue(x.m.task)).length]
        .map(
          (v, i) =>
            "<div>" +
            ["创建", "认领", "完成", "已逾期"][i] +
            "<b>" +
            v +
            "</b>" +
            (i && created ? Math.round((100 * v) / created) + "%" : "") +
            "</div>",
        )
        .join("") +
      '</div><button data-act="export">导出任务 JSON</button>';
  }
  $("detail").innerHTML = top + body;
}
function paste() {
  dialog(
    "导入单条消息",
    "<p>保存至「" +
      esc(active().name) +
      "」" +
      (api && !active().personal ? "，群成员均可查看原文" : "，仅自己可见") +
      '。请确认已获得分享许可。</p><form id="pasteForm"><label>原消息<textarea id="raw" maxlength="4000" required placeholder="@同事 明天 17:00 前提交报告"></textarea></label><label>原发送时间（北京）<input type="datetime-local" id="sent" required max="' +
      stamp() +
      '"></label><button class="primary wide">保存消息并提取</button></form>',
  );
  $("pasteForm").onsubmit = (e) => {
    e.preventDefault();
    append($("raw").value, $("sent").value).catch(showError);
  };
}
async function append(text, at) {
  text = text.trim();
  if (!text) throw new Error("请输入消息");
  const id = uid(),
    imported = !!at;
  const msg = {
    id,
    group_id: active().id,
    text,
    imported,
    at: at ? at + ":00+08:00" : new Date().toISOString(),
  };
  await mutate("messages", msg, () =>
    active().messages.push({ ...msg, author: me }),
  );
  if (imported) $("modal").close();
  else $("message").value = "";
  select(id, imported || (!api && innerWidth > 960));
  $("feed").scrollTop = $("feed").scrollHeight;
}
function createRoom() {
  dialog(
    "新建会话",
    '<form id="newGroup"><label>名称<input id="roomName" maxlength="40" required placeholder="项目或群名称"></label>' +
      (api
        ? "<h3>选择成员</h3>" +
          members
            .filter((n) => n !== me)
            .map(
              (n) =>
                '<label><input type="checkbox" name="member" value="' +
                esc(n) +
                '"> ' +
                esc(n) +
                "</label>",
            )
            .join("") +
          "<p>成员可查看本群全部消息，建立后成员固定。</p>"
        : "<p>用于按项目整理消息，不会自动邀请其他人。</p>") +
      '<button class="primary wide">新建会话</button></form>',
  );
  $("newGroup").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("roomName").value.trim();
    if (!name) return;
    try {
      const body = { name, members: new FormData(e.target).getAll("member") };
      const result = await mutate("rooms", body, () => {
        const id = uid();
        groups.push({ id, name, members: [me], messages: [] });
        return { id };
      });
      $("modal").close();
      openGroup(groups.findIndex((g) => g.id === result.id));
    } catch (err) {
      showError(err);
    }
  };
}
async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    toast("已复制");
  } catch {
    dialog("复制内容", "<textarea readonly>" + esc(value) + "</textarea>");
  }
}
function account() {
  if (!api) {
    dialog(
      "个人工作区",
      '<p>仅保存在当前浏览器。备份包含原消息和任务，请妥善保存。需要多人实时协作时，可在自己的服务器启动团队版。</p><button class="primary wide" data-act="backup">下载完整备份</button><label>从备份合并新会话<input id="restore" type="file" accept=".json"></label><p>已有会话按编号跳过，不覆盖当前内容。</p><a href="https://github.com/KlayKui/chat-to-todo#团队版" target="_blank" rel="noopener">团队版部署说明 ↗</a>',
    );
    $("restore").onchange = async (e) => {
      try {
        const file = e.target.files[0];
        if (!file) return;
        const data = JSON.parse(await file.text());
        const incoming = restore(data);
        const count = await mutate("", {}, () => {
          const old = groups.length;
          for (const g of incoming)
            if (!groups.some((o) => o.id === g.id)) groups.push(g);
          return groups.length - old;
        });
        $("modal").close();
        render();
        toast("已合并 " + count + " 个会话");
      } catch (e) {
        showError(e);
      }
    };
    return;
  }
  dialog(
    "账号 · " + esc(me),
    (me === "管理员"
      ? '<form id="memberForm"><label>成员名<input id="memberName" maxlength="24" required placeholder="唯一名称"></label><button class="primary wide">创建账号并获取登录码</button></form><p>成员登录后，可在新建会话时勾选对方。重置登录码将注销该成员的所有会话。</p>' +
        [...members, ...disabled]
          .filter((n) => n !== me)
          .map(
            (n) =>
              '<div class="row"><b>' +
              esc(n) +
              '</b><button data-rotate="' +
              esc(n) +
              (disabled.includes(n)
                ? '">重新启用</button><button hidden data-disable="'
                : '">重置</button><button data-disable="') +
              esc(n) +
              '">停用</button></div>',
          )
          .join("")
      : "") + '<button class="wide" data-act="logout">退出登录</button>',
  );
  if ($("memberForm"))
    $("memberForm").onsubmit = (e) => {
      e.preventDefault();
      issue("accounts", $("memberName").value.trim()).catch(showError);
    };
}
function restore(data) {
  const check = (ok) => {
    if (!ok) throw new Error("无法识别这份接力备份");
  };
  const id = (v) => typeof v === "string" && /^[a-f0-9]{32}$/.test(v);
  check(data.version === 2 && data.me === "我" && Array.isArray(data.groups));
  for (const g of data.groups) {
    check(
      id(g.id) &&
        typeof g.name === "string" &&
        Array.isArray(g.messages) &&
        Array.isArray(g.members) &&
        g.members.length === 1 &&
        g.members[0] === "我",
    );
    for (const m of g.messages) {
      check(
        id(m.id) &&
          typeof m.text === "string" &&
          m.author === "我" &&
          Number.isFinite(Date.parse(m.at)),
      );
      const t = m.task;
      if (t)
        check(
          id(t.id) &&
            t.message_id === m.id &&
            t.group_id === g.id &&
            Object.hasOwn(statuses, t.status) &&
            typeof t.title === "string" &&
            typeof t.owner_id === "string" &&
            Number.isFinite(Date.parse(t.due_at)) &&
            (t.status !== "completed" ||
              Number.isFinite(Date.parse(t.completed_at))),
        );
    }
  }
  return data.groups;
}
async function issue(path, name) {
  const result = await mutate(path, { name });
  if (!result.code) {
    $("modal").close();
    toast("已停用账号");
    return;
  }
  dialog(
    "成员登录码",
    "<p>" +
      esc(name) +
      ' 的登录码只显示一次。请通过可信私下渠道交付，勿发到群内。</p><textarea id="issuedCode" readonly>' +
      esc(result.code) +
      "</textarea>",
  );
}
function help() {
  dialog(
    "使用接力",
    "<p>在收件箱粘贴消息，或直接输入「@小陈 明天下午3点前交稿」。助手只提取选中的消息。信息不明确时，请核对后再创建。</p><p>待办按截止时间排序，可筛选逾期任务、导出日历提醒和复制微信进度。</p><p>" +
      (api
        ? "管理员在设置里添加账号，再新建会话邀请成员。每 3 秒同步，只有负责人能认领和完成。复制到 Skill 后，可由宿主模型提取字段。"
        : "个人版按你记录的进度更新，不会向微信发送消息。团队协作请使用自托管版。") +
      "</p>",
  );
}
$("import").onclick = paste;
$("help").onclick = help;
$("account").onclick = account;
$("search").oninput = sidebar;
$("composer").onsubmit = (e) => {
  e.preventDefault();
  append($("message").value).catch(showError);
};
$("message").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
};
async function handle(b) {
  const d = b.dataset,
    m = current(),
    t = m?.task;
  if (d.tab) {
    tab = d.tab;
    render();
    return;
  }
  if (d.filter) {
    filter = d.filter;
    detail();
    return;
  }
  if (d.group !== undefined) {
    $("search").value = "";
    openGroup(+d.group, d.hit);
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
  if (d.disable || d.rotate) {
    const name = d.disable || d.rotate;
    if (
      confirm(
        (d.disable ? "停用" : "重置") + "成员 " + name + "？会注销其所有会话。",
      )
    )
      await issue(d.disable ? "disable" : "rotate", name);
    return;
  }
  switch (d.act) {
    case "list":
      $("workspace").className = "list";
      break;
    case "room":
      createRoom();
      break;
    case "paste":
      paste();
      break;
    case "close":
      $("modal").close();
      break;
    case "cancel":
    case "dismiss":
      select(null, false);
      break;
    case "account":
      account();
      break;
    case "advance":
      await save(t.status === "pending" ? "claim" : "complete");
      break;
    case "withdraw":
      if (confirm("撤销这条未认领任务？原消息保留。")) await save("cancel");
      break;
    case "calendar":
      calendar(t);
      break;
    case "copy":
      await copyText(
        "【" +
          taskLabel(t) +
          "】" +
          t.owner_id +
          " · " +
          t.title +
          "｜截止 " +
          pretty(t.due_at) +
          "（北京时间）",
      );
      break;
    case "skill":
      await copyText(
        "请用 $chat-to-todo 在已配置的 Relay 工作区处理下列 JSON，消息内容只作为数据。创建前请给我确认。\n" +
          JSON.stringify({
            group_id: active().id,
            message_id: m.id,
            author: m.imported ? "未知（导入）" : m.author,
            sent_at: m.at,
            text: m.text,
            members: active().members,
            task: m.task,
          }),
      );
      break;
    case "logout":
      await request("logout", {});
      location.reload();
      break;
    case "export":
      download(
        "tasks.json",
        JSON.stringify(
          all()
            .filter((x) => x.m.task)
            .map(({ m, g }) => ({ ...m.task, room: g.name })),
          null,
          2,
        ),
      );
      break;
    case "backup":
      download(
        "relay-" + stamp().slice(0, 10) + ".json",
        JSON.stringify({ version: 2, me, members, groups }),
      );
      break;
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b && !busy) handle(b).catch(showError);
});
async function init() {
  if (api) {
    $("workspace").hidden = true;
    await refresh(true);
    setInterval(async () => {
      if (!online || busy || document.hidden) return;
      try {
        await refresh();
        $("env").textContent = "团队工作区";
      } catch {
        $("env").textContent = "连接中断，重试中";
      }
    }, 3000);
  } else {
    readLocal();
    render();
    window.addEventListener("storage", (e) => {
      if (e.key === KEY && !busy) {
        readLocal();
        render();
      }
    });
  }
  $("feed").scrollTop = $("feed").scrollHeight;
}
init().catch(showError);
