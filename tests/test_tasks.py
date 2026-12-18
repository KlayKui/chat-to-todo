import json
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from serve import Handler, HTTPServer, connect


class Demo(unittest.TestCase):
    def setUp(self):
        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        self.thread = threading.Thread(target=self.serve)
        self.thread.start()
        self.data = dict(title="提交回归报告", owner_id="qa", group_id="release",
                         creator_id="pm", message_id="m1", confirmed=True,
                         due_at="2099-01-01T16:00:00+08:00")

    def serve(self):
        self.server.db = connect(":memory:")
        self.server.serve_forever(poll_interval=0.02)
        self.server.db.close()

    def tearDown(self):
        self.server.shutdown()
        self.thread.join()
        self.server.server_close()

    def req(self, expected, path="", body=None, **headers):
        data = json.dumps(body).encode() if body is not None else None
        request = Request(self.url + "/api/tasks" + path, data,
                          {"Content-Type": "application/json", **headers})
        try:
            response = urlopen(request, timeout=3)
        except HTTPError as exc:
            response = exc
        with response:
            self.assertEqual(response.status, expected)
            return json.load(response)

    def test_lifecycle(self):
        task = self.req(201, body=self.data)
        self.assertEqual(task, self.req(200, body=self.data))
        self.req(409, body={**self.data, "title": "另一任务"})
        path = "/" + task["id"]
        actor = {"actor_id": "qa"}
        self.req(403, path + "/claim", {"actor_id": "pm"})
        self.req(409, path + "/complete", actor)
        self.assertEqual(self.req(200, path + "/claim", actor)["version"], 2)
        result = self.req(200, path + "/complete", actor)
        self.assertEqual(result["version"], 3)
        self.assertEqual(result["status"], "completed")
        self.assertEqual(result, self.req(200, path + "/claim", actor))
        self.assertEqual(result, self.req(200, "?group_id=release&message_id=m1"))
        self.req(404, "?group_id=other&message_id=m1")

    def test_invalid(self):
        for invalid in ({"title": " "}, {"confirmed": "true"}, {"owner_id": ""},
                        {"due_at": "2099-01-01T17:00"}, {"due_at": "2020-01-01T17:00Z"}):
            self.req(400, body={**self.data, **invalid})
        self.req(403, body=self.data, Origin="https://example.org")
        self.req(404, "?group_id=release&message_id=m1")

    def test_assets(self):
        with urlopen(self.url + "/", timeout=3) as response:
            self.assertIn(b'data-api="on"', response.read())
        with self.assertRaises(HTTPError) as ctx:
            urlopen(self.url + "/demo.sqlite3", timeout=3)
        self.assertEqual(ctx.exception.code, 404)
