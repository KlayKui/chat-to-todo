"""Relay team workspace. All mutations use the authenticated member's identity."""
import re
import sys
import uuid
from pathlib import Path
from datetime import datetime, timezone

from webcore import Error, issue, now, start, text

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "chat-to-todo" / "scripts"))
import tasks

NAME, PORT, EXTRA, PUBLIC = "relay", 8765, (), ()


def setup(db):
    tasks.schema(db)
    db.executescript("""
      CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, name TEXT, creator TEXT, personal INTEGER);
      CREATE TABLE IF NOT EXISTS members(room TEXT REFERENCES rooms(id), name TEXT REFERENCES accounts(name),
        PRIMARY KEY(room,name));
      CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, room TEXT REFERENCES rooms(id), sender TEXT,
        body TEXT, sent_at TEXT, imported INTEGER, created TEXT);
      CREATE INDEX IF NOT EXISTS room_idx ON messages(room);
      CREATE TABLE IF NOT EXISTS revision(value INTEGER);
      INSERT INTO revision SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM revision);
    """)
    if not db.execute("SELECT 1 FROM rooms").fetchone():
        room(db, "我的收件箱", "管理员", ["管理员"], True)


def room(db, title, user, people, personal=False):
    key = uuid.uuid4().hex
    db.execute("INSERT INTO rooms VALUES(?,?,?,?)", (key, title, user, int(personal)))
    db.executemany("INSERT INTO members VALUES(?,?)", [(key, p) for p in people])
    return key


def require_member(db, group, user):
    if not db.execute("SELECT 1 FROM members WHERE room=? AND name=?", (group, user)).fetchone():
        raise Error(403, "需要该会话的成员权限")


def snapshot(db, user, since):
    db.execute("BEGIN")
    rev = db.execute("SELECT value FROM revision").fetchone()[0]
    if since == str(rev):
        return {"rev": rev}
    names = [r[0] for r in db.execute("SELECT name FROM accounts WHERE secret IS NOT NULL ORDER BY rowid")]
    groups = []
    for r in db.execute("""SELECT rooms.* FROM rooms JOIN members ON rooms.id=members.room
                           WHERE members.name=? ORDER BY personal DESC,rooms.rowid DESC""", (user,)):
        people = [x[0] for x in db.execute("SELECT name FROM members WHERE room=?", (r["id"],))]
        by_message = {t["message_id"]: dict(t) for t in db.execute("SELECT * FROM tasks WHERE group_id=?", (r["id"],))}
        messages = [dict(id=m["id"], text=m["body"], author=m["sender"], imported=bool(m["imported"]),
                         at=m["sent_at"], task=by_message.get(m["id"])) for m in
                    db.execute("SELECT * FROM messages WHERE room=? ORDER BY rowid", (r["id"],))]
        groups.append({**dict(r), "members": people, "messages": messages})
    disabled = [r[0] for r in db.execute("SELECT name FROM accounts WHERE secret IS NULL")] if user == "管理员" else []
    return {"rev": rev, "me": user, "members": names, "groups": groups, "disabled": disabled}


def route(db, path, post, d, user):
    if path == "state" and not post:
        return 200, snapshot(db, user, d.get("since"))
    if path == "tasks" and not post:
        group = text(d, "group_id")
        require_member(db, group, user)
        return 200, tasks.find(db, group, text(d, "message_id"))
    if not post:
        raise Error(404, "未知接口")
    db.execute("BEGIN IMMEDIATE")
    if path in ("accounts", "rotate", "disable"):
        if user != "管理员":
            raise Error(403, "需要管理员权限")
        name = text(d, "name", 24)
        if re.search(r"[\s@、，,<>\x00-\x1f]", name) or name == "管理员":
            raise Error(400, "请使用唯一的简短成员名，不含空格或 @")
        if path == "accounts":
            db.execute("INSERT INTO accounts(name) VALUES(?)", (name,))
            room(db, "我的收件箱", name, [name], True)
        elif not db.execute("SELECT 1 FROM accounts WHERE name=?", (name,)).fetchone():
            raise Error(404, "没有该成员")
        if path == "disable":
            db.execute("UPDATE accounts SET secret=NULL WHERE name=?", (name,))
            db.execute("DELETE FROM sessions WHERE account=?", (name,))
            return 200, {}
        return 200, {"code": issue(db, name), "name": name}
    if path == "rooms":
        people = d.get("members")
        if not isinstance(people, list) or not all(isinstance(p, str) for p in people):
            raise Error(400, "请检查成员")
        allowed = {r[0] for r in db.execute("SELECT name FROM accounts WHERE secret IS NOT NULL")}
        if not set(people) <= allowed:
            raise Error(400, "包含无效账号")
        return 201, {"id": room(db, text(d, "name", 40), user, sorted(set(people + [user])))}
    if path == "messages":
        group = text(d, "group_id")
        require_member(db, group, user)
        key, body = text(d, "id", 64), text(d, "text", 4000)
        if not re.fullmatch("[a-f0-9]{16,64}", key):
            raise Error(400, "消息编号格式错误")
        imported = d.get("imported") is True
        at = now()
        if imported:
            at = datetime.fromisoformat(text(d, "at"))
            if not at.tzinfo or at > datetime.now(timezone.utc):
                raise Error(400, "请核对原消息的时区与时间")
            at = at.isoformat()
        prev = db.execute("SELECT * FROM messages WHERE id=?", (key,)).fetchone()
        if prev:
            if (prev["room"], prev["sender"], prev["body"]) != (group, user, body):
                raise Error(409, "消息编号冲突")
            return 200, {"id": key}
        db.execute("INSERT INTO messages VALUES(?,?,?,?,?,?,?)", (key, group, user, body, at, imported, now()))
        return 201, {"id": key}
    if path == "tasks":
        group = text(d, "group_id")
        require_member(db, group, user)
        owner = text(d, "owner_id")
        require_member(db, group, owner)
        if not db.execute("SELECT 1 FROM accounts WHERE name=? AND secret IS NOT NULL", (owner,)).fetchone():
            raise Error(400, "该负责人已停用")
        if not db.execute("SELECT 1 FROM messages WHERE room=? AND id=?", (group, text(d, "message_id"))).fetchone():
            raise Error(404, "原消息不存在")
        return tasks.create(db, {**d, "creator_id": user})
    match = re.fullmatch(r"tasks/([a-f0-9]{32})/(claim|complete|cancel)", path)
    if match:
        key, action = match.groups()
        row = db.execute("SELECT * FROM tasks WHERE id=?", (key,)).fetchone()
        if not row:
            raise Error(404, "待办不存在")
        require_member(db, row["group_id"], user)
        if action == "cancel":
            if user != row["creator_id"] or row["status"] != "pending":
                raise Error(409, "仅发起人可以撤销未认领的待办")
            db.execute("DELETE FROM tasks WHERE id=?", (key,))
            return 200, {"cancelled": key}
        return 200, tasks.transition(db, key, action, {"actor_id": user})
    raise Error(404, "未知接口")


def api(db, path, post, data, user, server):
    try:
        status, payload = route(db, path, post, data, user)
        if post:
            db.execute("UPDATE revision SET value=value+1")
        return status, payload
    except tasks.Problem as exc:
        raise Error(exc.status, str(exc)) from None


if __name__ == "__main__":
    start(sys.modules[__name__])
