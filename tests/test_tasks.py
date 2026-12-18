from pathlib import Path
import json
import os
import subprocess
import tempfile
import unittest
import sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]


class Workspace(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.start(True)

    def start(self, fresh):
        self.p = subprocess.Popen([sys.executable, '-X', 'utf8', str(ROOT/'serve.py'),
             '--db', str(Path(self.tmp.name)/'test.db'), '--port', '0'],
             stdout=subprocess.PIPE, encoding="utf8")
        self.addCleanup(self.stop, self.p)
        if fresh:
            self.admin = self.p.stdout.readline().strip().split()[-1]
        self.url = self.p.stdout.readline().strip().rstrip('/')
        self.assertTrue(self.url.startswith("http://127.0.0.1:"))

    def stop(self, p):
        p.terminate()
        p.wait(timeout=4)
        p.stdout.close()

    def req(self, path, data=None, code=None, status=200, **headers):
        if code:
            headers["Authorization"] = "Bearer "+code
        req = Request(self.url+"/api/"+path, data=None if data is None else json.dumps(data).encode(),
                      headers={"Content-Type":"application/json", **headers})
        try:
            resp = urlopen(req, timeout=5)
        except HTTPError as exc:
            resp = exc
        with resp:
            body = json.load(resp)
            self.assertEqual(resp.status, status, body)
            return body

    def test_roles_lifecycle_and_persistence(self):
        a = self.admin
        self.req("state", status=401)
        self.req("accounts", {"name":"QA"}, a, status=403, Origin="https://example.org")
        b = self.req("accounts", {"name":"QA"}, a)["code"]
        outsider = self.req("accounts", {"name":"Other"}, a)["code"]
        self.req("accounts", {"name":"invalid"}, b, 403)
        room = self.req("rooms", {"name":"回归测试","members":["QA"]}, a, 201)["id"]
        msg = self.req("messages", {"group_id":room, "text":"@QA 请测试", "id":"a"*32}, a, 201)
        self.assertNotIn(room,str(self.req("state",code=outsider)))
        data = dict(title="提交回归报告",owner_id="QA",group_id=room,creator_id="QA",
                    message_id=msg["id"],confirmed=True,due_at="2099-01-01T16:00:00+08:00")
        for change in [{"owner_id":"Other"},{"message_id":"not-real"},{"confirmed":"true"},{"due_at":"2020-01-01T12:00Z"}]:
            self.req("tasks",{**data,**change},a,403 if 'owner_id' in change else 404 if 'message_id' in change else 400)
        self.req("tasks",data,outsider,403)
        env={**os.environ, "RELAY_URL":self.url, "RELAY_CODE":a}
        task=json.loads(subprocess.check_output([sys.executable,str(ROOT/"chat-to-todo/scripts/tasks.py"),"create","--relay"],
                                             env=env,input=json.dumps(data).encode()))
        self.assertEqual(task["creator_id"],"管理员")
        self.assertEqual(task,self.req("tasks",data,a))
        self.req("tasks",{**data,"title":"不同"},a,409)
        path="tasks/"+task["id"]
        self.req(path+"/claim",{"actor_id":"QA"},a,403)
        self.req(path+"/complete",{},b,409)
        self.req(path+"/claim",{},b)
        self.req(path+"/cancel",{},a,409)
        self.req(path+"/complete",{},b)
        self.stop(self.p)
        self.start(False)
        self.assertEqual(self.req(path+"/claim",{},b)["version"],3)
        self.assertEqual(self.req("state",code=a)["groups"][1]["messages"][0]["task"]["status"],"completed")
        self.req("disable",{"name":"QA"},a)
        self.req("state",code=b,status=401)
