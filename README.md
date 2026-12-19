# 接力 Relay · 从群消息跟进到交付

[直接用个人版](https://klaykui.github.io/chat-to-todo/) · [下载团队版](https://github.com/KlayKui/chat-to-todo/archive/refs/heads/main.zip) · [Skill](chat-to-todo/SKILL.md) · [接口](chat-to-todo/references/api.md) · [群组实验方案](chat-to-todo/references/experiment.md)

从微信粘贴一条消息，或让团队在接力里直接讨论。选中需要跟进的内容，核对负责人和时间。任务创建后，进度留在原消息下面，待办页按截止时间汇总。

![接力团队版将任务卡片关联到原消息，侧栏显示负责人、截止时间和认领进度](preview.png)

## 哪个版本适合我

| | 个人版 | 团队版 |
|---|---|---|
| 启动 | 打开网页，或解压后打开 docs/index.html | 运行 Start.cmd 或 python serve.py |
| 数据 | 当前浏览器 localStorage | 自己服务器上的 SQLite |
| 负责人 | 自行记录对方实际进度 | 独立身份，仅负责人可认领、完成 |
| 原消息 | 自己输入或从微信粘贴 | 私人收件箱与多人群聊，群内同步 |
| 智能体 | 浏览器本地规则提取 | 同样的规则，另可通过 Codex Skill 调用团队 API |

两个版本分开保存。公开网页不登录微信，不读取剪贴板，不向群里发消息。个人版请定期在「设置」下载备份，换设备后可合并导入未出现的会话。清除网站数据会删除浏览器中的内容。请不要在共享浏览器存放敏感信息。

## 第一次使用

1. 新建项目会话，或者直接使用「我的收件箱」。输入消息，或点击「导入消息」并指定原发送时间。导入群聊前请核对可见范围。
2. 例如输入「@叶青 明天下午3点前提交双端回归报告」。选择「转为待办」。网页按北京时间解析今天、明天、后天和 YYYY-MM-DD 搭配具体时间。多人、过期或不确定的字段需要手动核对。确认后才会创建。
3. 在待办页筛选逾期、待认领或已完成。点任务返回原消息。可复制进度到微信，也可下载 .ics 导入日历，提醒设在截止前 30 分钟。日历文件为当前快照。
4. 在统计页查看当前账号可见的任务创建、认领、完成和逾期数量，或导出任务 JSON。已撤销的任务不计入统计。

## 团队版

需要 Python 3.10+，仅用标准库。Windows 可解压并双击 `Start.cmd`，其他系统在仓库根目录运行 `python3 serve.py`。打开终端打印的 [工作区](http://127.0.0.1:8765/)，使用首次启动显示的管理员登录码。服务运行时保留终端窗口。

- 管理员在「设置」创建成员，将各自的随机登录码通过可信私下渠道交付。登录码只显示一次，重置会注销原会话。管理员码遗失时，停止服务后在同一主机用 `python serve.py --reset-admin` 重新生成。不要把登录码贴到聊天或提交到仓库。
- 新建会话时勾选成员。群成员列表创建后固定，成员离开组织时可停用账号。每人另有私人收件箱。用两个独立浏览器登录即可在同一台电脑验证。不同标签页通常共享登录状态。
- 前台每 3 秒检查版本。负责人看到待认领数量，发起人可撤销尚未认领的任务。重复创建同一消息会返回已有任务或冲突。无需保持发起人在线。
- 默认数据库为 `~/.relay/workspace.sqlite3`。可用 `--db 路径` 和 `--port 8765` 指定位置和端口。备份时先停服务，复制整个数据目录。旧版 demo.sqlite3 缺少可核验身份和原消息，不自动并入。

### 让其他设备访问

默认只监听本机。要在团队网络使用，请为服务提供独立 HTTPS 域名，在同一主机配置反向代理并保留 Host。以已有域名和 Caddy 为例，替换示例域名后运行 `python serve.py --public-url https://relay.example.org`。

```caddy
relay.example.org {
    reverse_proxy 127.0.0.1:8765
}
```

仅面向小团队自托管。请限制到可信网络，在代理层设置请求频率、访问及备份策略。登录码相当于账号密钥，网页会话有效期七天。当前按版本返回完整可见会话，未提供大规模历史分页、企业单点登录或后台推送。

## Skill 和业务系统

复制仓库中的 `chat-to-todo` 子目录到 `~/.codex/skills/`。默认 CLI 的独立个人库在 `~/.chat-to-todo/tasks.sqlite3`。团队接入时，给可信的宿主进程设置 `RELAY_URL` 和 `RELAY_CODE`，用独立的普通成员账号，限制其可见群。选择一条消息，点击「复制给 Codex Skill」，粘贴给已安装该 Skill 的 Codex。确认后使用 `--relay` 写回团队服务。浏览器无需模型密钥。

请求头使用 `Authorization: Bearer <个人登录码>`，POST 为 JSON。GET /api/state 返回可见会话及版本号，后续带 ?since=版本号 可检查是否变化。POST /api/messages 传 group_id、16 至 64 位小写十六进制幂等 id 和 text。任务接口见[操作契约](chat-to-todo/references/api.md)。服务端按账号分配权限，请在取得用户确认后才调用写入接口。

## 验证

```sh
python -m unittest discover -s tests -v
# 可选浏览器测试，需要 Node.js
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser.cjs
```

测试使用临时库，覆盖两个浏览器、CLI 写入、服务重启、越权拒绝、去重和任务回写。设置 CHROME_PATH 可使用已有 Chrome。

[项目集](https://klaykui.github.io/chat-to-todo/portfolio.html) · [信达 Signal Desk](https://klaykui.github.io/signal-desk/)
