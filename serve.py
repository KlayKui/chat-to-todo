"""Run the local gallery demo. Only explicitly listed web assets are served."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import re
import sqlite3
import sys
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "chat-to-todo" / "scripts"))
from tasks import Problem, connect, create, field, find, transition


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Keep source IDs out of logs.

    def send(self, status, data, mime="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def handle_request(self):
        host = self.headers.get("Host")
        port = self.server.server_port
        if host not in (f"127.0.0.1:{port}", f"localhost:{port}"):
            raise Problem(403, "仅允许本机访问")
        if self.headers.get("Origin", f"http://{host}") != f"http://{host}":
            raise Problem(403, "拒绝跨站请求")
        url = urlsplit(self.path)
        db = self.server.db
        if self.command == "GET":
            files = {"/": ("index.html", "text/html"), "/index.html": ("index.html", "text/html"),
                     "/app.js": ("app.js", "text/javascript"), "/style.css": ("style.css", "text/css")}
            if url.path in files:
                name, mime = files[url.path]
                body = (ROOT / "docs" / name).read_bytes()
                if name == "index.html":
                    body = body.replace(b'data-api="off"', b'data-api="on"')
                return self.send(200, body, mime)
            if url.path == "/api/tasks":
                query = {k: v[0] for k, v in parse_qs(url.query).items()}
                return self.send(200, find(db, field(query, "group_id"), field(query, "message_id")))
        else:
            if self.headers.get_content_type() != "application/json":
                raise Problem(415, "请使用 application/json")
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 16384:
                raise Problem(413, "请求体为空或过大")
            data = json.loads(self.rfile.read(size))
            if url.path == "/api/tasks":
                return self.send(*create(db, data))
            match = re.fullmatch(r"/api/tasks/([a-f0-9]{32})/(claim|complete)", url.path)
            if match:
                return self.send(200, transition(db, *match.groups(), data))
        raise Problem(404, "没有该接口")

    def do_GET(self):
        self.connection.settimeout(5)
        try:
            self.handle_request()
        except Problem as error:
            self.send(error.status, {"error": str(error)})
        except (ValueError, RecursionError):
            self.send(400, {"error": "请求格式错误"})
        except sqlite3.Error:
            self.send(503, {"error": "数据库暂不可用，请查询原卡片后再试"})

    do_POST = do_GET


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--db", default=str(ROOT / "demo.sqlite3"))
    args = parser.parse_args()
    with HTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.db = connect(args.db)
        print(f"http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.db.close()
