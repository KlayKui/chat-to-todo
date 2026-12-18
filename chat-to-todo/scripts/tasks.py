"""Local task store shared by the skill CLI and the loopback demo API."""
import argparse
import json
import re
import sqlite3
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def field(data, key, limit=128):
    value = data.get(key) if isinstance(data, dict) else None
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise Problem(400, f"请检查 {key}，长度应为 1 到 {limit} 个字符")
    return value.strip()


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, group_id TEXT NOT NULL, message_id TEXT NOT NULL,
        title TEXT NOT NULL, owner_id TEXT NOT NULL, due_at TEXT NOT NULL,
        creator_id TEXT NOT NULL, status TEXT NOT NULL, version INTEGER NOT NULL,
        created_at TEXT NOT NULL, claimed_at TEXT, completed_at TEXT,
        UNIQUE(group_id, message_id))""")
    return db


def find(db, group, message):
    row = db.execute("SELECT * FROM tasks WHERE group_id=? AND message_id=?",
                     (group, message)).fetchone()
    if row is None:
        raise Problem(404, "这条消息还没有待办")
    return dict(row)


def create(db, data):
    if not isinstance(data, dict) or data.get("confirmed") is not True:
        raise Problem(400, "需要发起人明确确认")
    fields = {k: field(data, k) for k in
              ("group_id", "message_id", "title", "owner_id", "due_at", "creator_id")}
    value = fields["due_at"]
    try:
        if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)", value):
            raise ValueError
        due = datetime.fromisoformat(value.replace("Z", "+00:00"))
        fields["due_at"] = due.isoformat(timespec="seconds")
    except ValueError:
        raise Problem(400, "截止时间需要有效的日期、时间和时区") from None
    with db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT * FROM tasks WHERE group_id=? AND message_id=?",
                              (fields["group_id"], fields["message_id"])).fetchone()
        if existing:
            if any(existing[k] != v for k, v in fields.items()):
                raise Problem(409, "原消息已有另一份待办，请查看原卡片")
            return 200, dict(existing)
        if due <= datetime.now(timezone.utc):
            raise Problem(400, "截止时间已过，请重新确认")
        db.execute("""INSERT INTO tasks
            (id, group_id, message_id, title, owner_id, due_at, creator_id, status, version, created_at)
            VALUES (:id, :group_id, :message_id, :title, :owner_id, :due_at, :creator_id, 'pending', 1, :created_at)""",
                   {**fields, "id": uuid.uuid4().hex, "created_at": now()})
        return 201, find(db, fields["group_id"], fields["message_id"])


def transition(db, task_id, action, data):
    actor = field(data, "actor_id")
    moves = {"claim": ("pending", "claimed", "claimed_at"),
             "complete": ("claimed", "completed", "completed_at")}
    if action not in moves:
        raise Problem(400, "未知操作")
    before, after, stamp = moves[action]
    with db:
        db.execute("BEGIN IMMEDIATE")
        task = db.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
        if not task:
            raise Problem(404, "找不到待办")
        if actor != task["owner_id"]:
            raise Problem(403, "只有负责人可以执行此操作")
        if task[stamp]:
            return dict(task)
        if task["status"] != before:
            raise Problem(409, "请先认领，再完成")
        db.execute(f"UPDATE tasks SET status=?, {stamp}=?, version=version+1 WHERE id=?",
                   (after, now(), task_id))
        return find(db, task["group_id"], task["message_id"])


def main():
    parser = argparse.ArgumentParser(description="读取标准输入中的 UTF-8 JSON，操作本地待办")
    parser.add_argument("action", choices=["create", "get", "claim", "complete"])
    parser.add_argument("--db", type=Path, default=Path.home() / ".chat-to-todo" / "tasks.sqlite3")
    args = parser.parse_args()
    try:
        data = json.loads(sys.stdin.buffer.read())
        args.db.parent.mkdir(parents=True, exist_ok=True)
        db = connect(args.db)
        if args.action == "create":
            _, task = create(db, data)
        elif args.action == "get":
            task = find(db, field(data, "group_id"), field(data, "message_id"))
        else:
            task = transition(db, field(data, "id"), args.action, data)
        print(json.dumps(task, ensure_ascii=False))
    except (Problem, ValueError, OSError, sqlite3.Error) as error:
        print(json.dumps({"error": str(error)}, ensure_ascii=False), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    sys.exit(main())
