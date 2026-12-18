# 接力 Relay · 群聊消息转待办

**[打开在线体验](https://klaykui.github.io/chat-to-todo/) · [产品决策与试验](chat-to-todo/references/experiment.md) · [任务接口](chat-to-todo/references/api.md) · [Agent Skill](chat-to-todo/SKILL.md)**

项目群里一句「@陈默 明天 17:00 前提交双端回归报告」很快会被新消息顶走。接力把原消息留在会话里，让发起人和执行人看到同一张任务卡片。

![接力的会话、消息与待办草稿](preview.png)

## 一分钟体验

1. 打开「搜索 3.2 发布群」，点击已选中的消息，核对草稿并确认创建。
2. 切换到陈默视角，认领并标记完成。回到「待办」点击任务可定位原消息。
3. 进入「客户反馈跟进」，看两个人同时被 @ 时助手如何追问。切换手动填写，对比操作成本。
4. 查看「数据」和「API」，检查事件漏斗与每次写入的输入、返回值。右上角可重新体验。

也可在群内发一条模拟消息，或从个人微信复制一条脱敏消息到「微信导入」。支持 `@名字 明天 17:00 前提交报告` 和 `@名字 2030-05-18 16:00 前核对清单` 等格式。导入时按原始发送时间计算“明天”。创建后可复制当前进度，在微信引用回复。

## 三个产品取舍

| 场景 | 决策 | 衡量方式 |
| --- | --- | --- |
| 多个成员被提及 | 留空负责人，向发起人私下追问 | 负责人改动与错派反馈 |
| 创建成功但无人接手 | 分开记录创建、认领和完成，向负责人展示提醒 | 认领数 / 主动打开草稿数 |
| 同一消息重复提交 | 群与消息联合去重，状态变化写回同一卡片 | 重复任务率、卡片同步失败率 |

[群组对照方案](chat-to-todo/references/experiment.md)说明采样、观察窗口和异常诊断。在线数据是本次交互计数，首条自动打开的示范草稿也会计入。没有线上效果声明。

## 运行方式

| 入口 | 提取与存储 | 适合 |
| --- | --- | --- |
| 在线演示或双击 `docs/index.html` | 本地规则预填，页面内存，刷新清空 | 快速体验、移动端查看 |
| `python serve.py` | 同一界面调用本机 HTTP API，任务写入 SQLite | 联调、测试幂等和角色约束 |
| [chat-to-todo](chat-to-todo/) | 由宿主模型理解消息，用户确认后调用本地 CLI 或已授权工具 | 在支持 Skill 的智能体里使用 |

Python 3.10+，服务端仅依赖标准库。启动后打开 [本机工作区](http://127.0.0.1:8765/)。原消息只在页面内存中，刷新会开启新会话。数据库保留任务，记录 API 页的 group_id 和 message_id 可跨会话查询。正在显示的任务每 5 秒查询本机进度。测试可使用 `python serve.py --db :memory:`。

安装 Skill 时把仓库中的 `chat-to-todo` 子目录复制到 `~/.codex/skills/` 下，新会话尝试以下请求。

> 用 $chat-to-todo 处理这条消息。周宁说“@陈默 @苏禾 明天下午把回归结果发给我。”先问我缺少的信息。

## 验证

```sh
python -m unittest discover -s tests -v
# 可选的界面验收，需要 Node.js 和 Playwright
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser.cjs
```

可设置 CHROME_PATH 指向现有 Chrome，或将 TEST_URL 设为本机服务地址，验证真实 HTTP 流程。

## 边界

这是单人多角色的企业 IM 交互原型。网页不会登录微信、向真实群发送消息或调用外部模型。本机 API 只供演示，没有生产身份认证。角色切换用于模拟提醒和协作。接入正式系统时需要身份认证、成员权限、审计和通知回执。请勿填写敏感内容。

示例成员及对话均为虚构。「北邮读书节复盘」参考[北京邮电大学图书馆 2025 年活动通知](https://libportal.bupt.edu.cn/a/zuixingonggao/2025/0401/4848.html)，不代表主办方实际工作记录。

相关作品 · [作品集入口](https://klaykui.github.io/chat-to-todo/portfolio.html) · [信达 Signal Desk](https://klaykui.github.io/signal-desk/)，从业务事件生成分发名单、模拟触达并跟进未确认成员。
