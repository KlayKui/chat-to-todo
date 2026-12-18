"""Small same-origin JSON service, shared by the two independently shipped apps."""
import argparse
import hashlib
import json
import secrets
import sqlite3
import time
from datetime import datetime, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs


class Error(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


def text(d, k, n=128):
    v = d.get(k)
    if not isinstance(v, str) or not v.strip() or len(v) > n or "\0" in v:
        raise Error(400, f"请检查 {k}（1–{n} 个字符）")
    return v.strip()


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connection(path):
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def issue(db, user):
    code = secrets.token_urlsafe(32)
    db.execute("UPDATE accounts SET secret=? WHERE name=?", (digest(code), user))
    db.execute("DELETE FROM sessions WHERE account=?", (user,))
    return code


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *args):
        pass

    def reply(self, status, payload, mime="application/json"):
        if not isinstance(payload, bytes):
            payload = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        if self.cookie is not None:
            secure = "; Secure" if self.server.origin.startswith("https:") else ""
            self.send_header("Set-Cookie", f"{self.server.app.NAME}_sid={self.cookie}; Path=/; HttpOnly; "
                             f"SameSite=Strict; Max-Age={604800 if self.cookie else 0}{secure}")
        self.end_headers()
        self.wfile.write(payload)

    def dispatch(self):
        app = self.server.app
        url = urlsplit(self.path)
        path = url.path
        origin = self.server.origin
        host = self.headers.get("Host")
        if host != urlsplit(origin).netloc or self.headers.get("Origin", origin) != origin:
            raise Error(403, "请使用服务配置的地址访问")
        if self.command == "GET" and path in ("/", "/index.html", "/app.js", "/style.css", *app.EXTRA):
            file = app.ROOT / "docs" / (path.lstrip("/") or "index.html")
            mime = {".js": "text/javascript", ".html": "text/html", ".css": "text/css"}[file.suffix]
            content = file.read_bytes()
            if file.suffix == ".html":
                content = content.replace(b'data-api="off"', b'data-api="on"')
            return self.reply(200, content, mime)
        if not path.startswith("/api/"):
            raise Error(404, "没有该地址")
        post = self.command == "POST"
        if post:
            if self.headers.get_content_type() != "application/json":
                raise Error(415, "请使用 JSON")
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 512000:
                raise Error(413, "请求大小无效")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise Error(400, "需要 JSON 对象")
        else:
            data = {k: v[0] for k, v in parse_qs(url.query).items()}
        db = connection(self.server.database)
        try:
            with db:
                status, body = self.route(db, path[5:], post, data)
            self.reply(status, body)
        finally:
            db.close()

    def route(self, db, path, post, data):
        if path in self.server.app.PUBLIC and post:
            return self.server.app.api(db, path, post, data, None, self.server)
        if path == "login" and post:
            user = db.execute("SELECT name FROM accounts WHERE secret=?", (digest(text(data, "code")),)).fetchone()
            if not user:
                raise Error(401, "登录码无效或已撤销")
            self.cookie = secrets.token_urlsafe(32)
            db.execute("DELETE FROM sessions WHERE expires<=?", (time.time(),))
            db.execute("INSERT INTO sessions VALUES(?,?,?)", (digest(self.cookie), user[0], time.time()+604800))
            return 200, {"name": user[0]}
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            user = db.execute("SELECT name FROM accounts WHERE secret=?", (digest(auth[7:]),)).fetchone()
        else:
            cookie = SimpleCookie(self.headers.get("Cookie", ""))
            token = cookie.get(self.server.app.NAME + "_sid")
            sid = digest(token.value if token else "")
            user = db.execute("SELECT account FROM sessions WHERE sid=? AND expires>?", (sid, time.time())).fetchone()
            if path == "logout" and post:
                db.execute("DELETE FROM sessions WHERE sid=?", (sid,))
                self.cookie = ""
                return 200, {}
        if not user:
            raise Error(401, "请使用个人登录码登录")
        return self.server.app.api(db, path, post, data, user[0], self.server)

    def do_GET(self):
        self.cookie = None
        try:
            self.dispatch()
        except Error as exc:
            self.reply(exc.status, {"error": str(exc)})
        except (ValueError, TypeError, RecursionError, OverflowError):
            self.reply(400, {"error": "请检查参数格式"})
        except sqlite3.IntegrityError:
            self.reply(409, {"error": "已有同名或重复记录，请刷新查看"})
        except sqlite3.Error:
            self.reply(503, {"error": "数据库不可用，请检查存储空间后刷新"})

    do_POST = do_GET


def start(app):
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=app.PORT)
    parser.add_argument("--db", type=Path, default=Path.home()/("."+app.NAME)/"workspace.sqlite3")
    parser.add_argument("--public-url", help="HTTPS origin behind a reverse proxy, without trailing slash")
    parser.add_argument("--reset-admin", action="store_true", help="rotate admin code and revoke active admin sessions")
    args = parser.parse_args()
    if args.public_url:
        parsed = urlsplit(args.public_url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or args.public_url != "https://"+parsed.netloc:
            parser.error("Use a standalone HTTPS origin without a path")
    args.db.parent.mkdir(parents=True, exist_ok=True)
    db = connection(args.db)
    db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS accounts(name TEXT PRIMARY KEY,secret TEXT UNIQUE);
        CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY,account TEXT REFERENCES accounts(name),expires REAL);
    """)
    with db:
        fresh = db.execute("INSERT OR IGNORE INTO accounts(name) VALUES('管理员')").rowcount
        app.setup(db)
        if fresh or args.reset_admin:
            print("管理员登录码（请单独保存） " + issue(db, "管理员"), flush=True)
    db.close()
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.app = app
        server.database = args.db
        server.origin = args.public_url or f"http://127.0.0.1:{server.server_port}"
        print(server.origin + "/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
