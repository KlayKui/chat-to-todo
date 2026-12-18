# 本地操作和接口

## Skill 调用

从 Skill 目录运行 `python -X utf8 scripts/tasks.py <操作>`，以 UTF-8 JSON 从标准输入传参，读取标准输出的单条 JSON。不要将消息正文拼入 shell 命令。失败返回非零退出码和标准错误。默认库位于 `~/.chat-to-todo/tasks.sqlite3`。可用 `--db 路径` 指向指定数据库，查询和更新须使用同一库。仅在已确认的本地模式运行。

| 操作 | 输入 | 对应的演示 HTTP 接口 |
| --- | --- | --- |
| create | 下方完整对象 | POST /api/tasks |
| get | group_id、message_id | GET /api/tasks?group_id=release&message_id=m1 |
| claim | id、actor_id | POST /api/tasks/{id}/claim，正文只需 actor_id |
| complete | id、actor_id | POST /api/tasks/{id}/complete，正文只需 actor_id |

```json
{
  "group_id": "release",
  "message_id": "m1",
  "creator_id": "organizer",
  "title": "提交双端回归报告，重点标注阻塞问题",
  "owner_id": "chen",
  "due_at": "2027-03-12T17:00:00+08:00",
  "confirmed": true
}
```

本地无成员目录时，可用经确认且无歧义的成员称谓作为本地 owner_id。粘贴的消息没有来源 ID 时使用 group_id 为 local、message_id 为新 UUID 的组合，同一草稿和重试复用此组合。保留回执以便后续查询。需用真实时间替换已过期的示例日期。

Windows PowerShell 查询示例（标准输入使用 UTF-8）

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
'{"group_id":"release","message_id":"m1"}' | python -X utf8 scripts/tasks.py get
```

## HTTP 行为

项目根目录运行 `python serve.py`，使用 http://127.0.0.1:8765 和 JSON 请求体。默认库为项目下的 demo.sqlite3，与 Skill 私人库隔离。请求体上限 16 KiB。演示只信任本机操作人，actor_id 和 confirmed 是演示参数，不能证明身份或授权。不要开放公网或接入真实用户数据。

- 新建返回 201 和任务对象。对象包含创建字段（去掉 confirmed）及 id、status、version、created_at、claimed_at、completed_at。事件时间为 UTC，未发生为 null。初始状态 pending，版本 1。
- 同一群和消息用相同参数重试返回 200 和现有记录，参数不同返回 409。请求超时先 get。查不到才可用原参数重试一次，仍不确定则停止。
- 仅负责人可将 pending 变为 claimed，再变为 completed。每步增加一个版本。重复操作返回 200 和当前状态，不回退。客户端按群和消息定位卡片，比较版本后刷新。
- 错误体为 `{"error":"原因"}`。400 表示字段或确认无效，403 表示身份不匹配或来源受限，404 表示记录不存在，409 表示关联或状态冲突，413/415 表示请求体大小或格式异常，503 表示数据库不可用。

## 平台适配边界

生产接入时由服务端从已认证会话推导操作者，验证租户、群权限、成员和确认草稿版本。以租户、群、消息作为幂等键，持久化 task_id 和 card_id 映射。订阅平台任务事件时校验签名、防重放，读取最新任务快照，按版本覆盖原卡片。平台不允许编辑原消息时用其支持的关联卡片能力，无法关联就告知发起人。提醒发送、送达和认领分别记录。这里没有提供任何厂商凭据、机器人或后台通知服务。
