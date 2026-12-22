"""Futtatás: python3 -B -m unittest discover tests"""
import base64
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

os.environ["FC_DATA"] = tempfile.mkdtemp(prefix="fcnaplo-test-")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import server  # noqa: E402

JPG = base64.b64encode(b"\xff\xd8\xff" + b"x" * 50).decode()


def match(**kw):
    m = {"played_at": "2026-12-21T20:00", "home_user": 0, "home": {"team": "A", "goals": 2}, "away": {"team": "B", "goals": "1"}}
    return {**m, **kw}


class Clean(unittest.TestCase):
    def test_minimal(self):
        when, m = server.clean_match(match())
        self.assertEqual((when, m["away"]["goals"], m["events"]), ("2026-12-21T20:00", 1, []))

    def test_rejects(self):
        bad = [match(played_at="x"), match(home_user=2), match(home={"team": "", "goals": 1}), match(home={"team": "A", "goals": 1.5}),
               match(events=[{"type": "goal", "side": "home", "minute": "abc"}]), match(events=[{"type": "x", "side": "home"}]),
               match(home={"team": "A", "goals": 1, "pens": 4}),
               match(home={"team": "A", "goals": 1, "players": [{"name": "X", "rating": 86}]})]
        for m in bad:
            with self.subTest(m=m), self.assertRaises(server.Bad):
                server.clean_match(m)

    def test_values(self):
        _, m = server.clean_match(match(
            home={"team": "A", "goals": 2, "players": [{"name": " X ", "rating": "8,6", "goals": 2, "assists": ""}, {"name": ""}]},
            events=[{"type": "goal", "side": "home", "minute": "45+2'", "player": "X"}, {"type": "yellow", "side": "away", "own_goal": True}],
            stats=[{"label": "Lövések", "home": "9", "away": ""}, {"label": "Üres"}], images=["../etc/passwd"]))
        p = m["home"]["players"]
        self.assertEqual((len(p), p[0]["name"], p[0]["rating"], p[0]["goals"], p[0]["assists"]), (1, "X", 8.6, 2, None))
        self.assertEqual((m["events"][0]["minute"], m["events"][1]["own_goal"]), ("45+2", False))
        self.assertEqual((m["stats"], m["images"]), ([{"label": "Lövések", "home": 9, "away": None}], []))


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server.init()
        cls.srv = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        server.PORT = cls.srv.server_port
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()


    def test_other_device_needs_key(self):
        def get(path, headers):
            c = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=5)
            c.request("GET", path, headers={"Host": f"192.168.0.9:{server.PORT}", **headers})
            r = c.getresponse(); r.read(); c.close()
            return r
        key = server.lan_key()
        self.assertEqual(get("/api/data", {}).status, 403)
        self.assertEqual(get("/k/rossz", {}).status, 403)
        self.assertEqual(get("/api/data", {"Cookie": "fc_key=abc"}).status, 403)
        r = get("/k/" + key, {})
        self.assertEqual((r.status, r.getheader("Location")), (302, "/"))
        cookie = r.getheader("Set-Cookie").split(";")[0]
        self.assertEqual(get("/api/data", {"Cookie": cookie}).status, 200)
        self.assertEqual(get("/api/data", {"Cookie": cookie, "Origin": "http://evil.example"}).status, 403)

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def call(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=5)
        c.request(method, path, json.dumps(body) if body is not None else None, headers or {})
        r = c.getresponse()
        raw = r.read()
        c.close()
        return r.status, json.loads(raw) if "json" in r.getheader("Content-Type") else raw

    def test_foreign_sites_blocked(self):
        self.assertEqual(self.call("GET", "/api/data", headers={"Origin": "http://evil.example"})[0], 403)
        self.assertEqual(self.call("GET", "/api/data", headers={"Host": "evil.example"})[0], 403)
        self.assertEqual(self.call("GET", "/../server.py")[0], 404)

    def test_capture_to_match(self):
        for _ in range(2):
            self.assertEqual(self.call("POST", "/api/captures", {"image": JPG})[0], 201)
        images = self.call("GET", "/api/watch")[1]["groups"][0]["images"]
        self.assertEqual(len(images), 2)
        self.assertEqual(self.call("DELETE", "/api/captures", {"names": images[:1]})[0], 200)
        self.assertFalse((server.IMAGES / images[0]).exists())
        gamer = {"team": "A", "goals": 2, "gamer": "Player 1"}
        status, r = self.call("POST", "/api/matches", match(home=gamer, home_user=1, images=images[1:]))
        self.assertEqual((status, self.call("GET", "/api/watch")[1]["groups"]), (201, []))
        # a játékosnévből a következő meccsnél már kiderül, ki volt a hazai
        self.assertEqual(server.guess_home_user({"home": {"gamer": "player 1"}, "away": {"gamer": None}}), 1)
        self.assertEqual(server.guess_home_user({"home": {"gamer": None}, "away": {"gamer": "PLAYER 1"}}), 0)
        self.assertIsNone(server.guess_home_user({"home": {"gamer": "ki ez"}, "away": {"gamer": None}}))
        self.assertEqual(self.call("DELETE", f"/api/matches/{r['id']}")[0], 200)
        self.assertFalse((server.IMAGES / images[1]).exists())

    def test_bad_requests(self):
        self.assertEqual(self.call("POST", "/api/captures", {"image": "bm9wZQ=="})[0], 400)
        self.assertEqual(self.call("POST", "/api/matches", {"home": 5})[0], 400)
        self.assertEqual(self.call("POST", "/api/extract", {"captures": ["nincs.jpg"]})[0], 400)
        self.assertEqual(self.call("DELETE", "/api/matches/999")[0], 404)


if __name__ == "__main__":
    unittest.main()
