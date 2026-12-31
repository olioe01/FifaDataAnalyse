"""Futtatás: python3 -B -m unittest discover tests"""
import base64
import http.client
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer
from pathlib import Path

os.environ["FC_DATA"] = tempfile.mkdtemp(prefix="fcnaplo-test-")
os.environ["FC_SITE_REMOTE"] = os.path.join(os.environ["FC_DATA"], "tavoli.git")  # a tesztek sosem tölthetnek fel a netre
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
        bad = [match(played_at="x"), match(home_user=2), match(away_user=0), match(home_user=None), match(home={"team": "", "goals": 1}), match(home={"team": "A", "goals": 1.5}),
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


class Enrich(unittest.TestCase):
    IMG = "a" * 32 + ".jpg"

    def side(self, goals, *players):
        base = {"pos": "ST", "rating": 7, "goals": 0, "assists": 0, "stats": [], "ovr": None, "full": None, "potm": False, "card": None, "heat": False}
        return {"team": "A", "goals": goals, "players": [{**base, **p} for p in players]}

    def test_prompt_formats(self):
        self.assertIn("NEVEK", server.PROMPT % ("a", "b", "c", "NEVEK"))

    def test_image_numbers_become_names(self):
        m = {"home": self.side(1, {"name": "X", "card": 0, "heat": True}), "away": self.side(0, {"name": "Y"}, {"name": "Z", "card": 9, "heat": True}),
             "header_image": 0, "shots_image": 7, "event_faces": [{"image": 0, "side": "away", "slot": 3, "player": "y"}, {"image": 0, "side": "home", "slot": 1, "player": "X"}]}
        m = server.name_images(m, [self.IMG])
        self.assertEqual(m["art"], {"header": self.IMG, "shots": None})
        self.assertEqual(m["home"]["players"][0]["face"], self.IMG + "-face")
        self.assertEqual([p["face"] for p in m["away"]["players"]], [self.IMG + "-a3", None])
        self.assertFalse(m["away"]["players"][1]["heat"])

    def test_keeps_saved_values(self):
        wrong = [{"label": str(i), "value": i} for i in range(10)]
        goal = {"type": "goal", "side": "home", "minute": "5", "player": "X"}
        old = {"home": self.side(1, {"name": "Tóth", "rating": 8, "stats": wrong}, {"name": "X"}), "away": self.side(0),
               "events": [goal], "stats": [{"label": "L", "home": 1, "away": 2}]}
        new = {"home": self.side(1, {"name": "Toth", "rating": 5, "ovr": 80}, {"name": "X", "stats": wrong}), "away": self.side(0, {"name": "Új"}),
               "events": [{**goal, "minute": "6"}, {"type": "sub", "side": "home", "player": "X", "off": "Y"}],
               "stats": [{"label": "L", "home": 9, "away": 9}, {"label": "M", "home": 1, "away": 1}], "clock": 121, "art": {"header": self.IMG, "shots": None}}
        m = server.enrich(old, new)
        toth, x = m["home"]["players"]
        # a másik játékostól odakeveredett statisztika eltűnik, a kézzel is javítható értékelés marad
        self.assertEqual((toth["rating"], toth["ovr"], toth["stats"], x["stats"]), (8, 80, [], wrong))
        self.assertEqual([e["type"] for e in m["events"]], ["goal", "sub"])
        self.assertEqual((m["events"][0]["minute"], m["stats"][0]["home"], len(m["stats"])), ("5", 1, 2))
        self.assertEqual(len(m["away"]["players"]), 1)

    def test_missing_scorers_filled(self):
        goal = {"type": "goal", "side": "home", "minute": "5", "player": "Le Fee"}
        def run(goals, *events):
            m = {"home": self.side(goals, {"name": "Le Fée", "goals": 2}, {"name": "Y", "goals": 1}), "away": self.side(0), "events": list(events)}
            return [(e["player"], e["minute"]) for e in server.fill_scorers(m)["events"]]
        self.assertEqual(run(3, goal), [("Le Fee", "5"), ("Le Fée", None), ("Y", None)])
        self.assertEqual(run(4, goal, {**goal, "player": "Z", "own_goal": True})[2:], [("Le Fée", None), ("Y", None)])
        self.assertEqual(len(run(5, goal)), 1)   # nem jön ki az eredmény: nem találgat
        self.assertEqual(len(run(3, goal, {**goal, "player": None})), 2)

    def test_other_score_refused(self):
        with self.assertRaises(server.Bad):
            server.enrich({"home": self.side(1), "away": self.side(0)}, {"home": self.side(2), "away": self.side(0)})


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
        key = server.link_key("lan_key")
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

    def test_publish(self):
        """A nyilvános csomagban semmi olyan nem lehet, ami nincs kifejezetten kiválasztva."""
        subprocess.run(["git", "init", "-q", "--bare", server.SITE_REMOTE], check=True)
        head = "b" * 32 + ".jpg"
        (server.ART / f"{head}-homecrest").write_bytes(b"x")
        home = {"team": "A", "goals": 2, "gamer": "TitkosGamer", "players": [{"name": "P", "rating": 7, "goals": 2, "card": head, "face": head + "-face"}]}
        mid = self.call("POST", "/api/matches", match(home=home, notes="titkos jegyzet", art={"header": head}))[1]["id"]
        try:
            status, info = self.call("POST", "/api/publish", {})
            self.assertEqual((status, info["matches"]), (200, len(server.load_all()["matches"])))
            show = lambda *a: subprocess.run(["git", "-C", server.SITE_REMOTE, *a], capture_output=True, check=True).stdout.decode()
            files = show("ls-tree", "-r", "--name-only", "main").split()
            self.assertEqual(sorted(f for f in files if not f.startswith("art/")), [".nojekyll", "app.js", "data.json", "index.html", "site.css", "site.js", "style.css"])
            self.assertEqual([f for f in files if f.startswith("art/")], [f"art/{'b' * 32}-homecrest.jpg"])
            raw = show("show", "main:data.json")
            for secret in ("TitkosGamer", "gamer", "titkos jegyzet", "lan", server.link_key("lan_key"), server.link_key("tip_key")):
                self.assertNotIn(f'"{secret}"', raw)
                self.assertNotIn(secret if len(secret) > 5 else "\0", raw)
            m = next(m for m in json.loads(raw)["matches"] if m["id"] == mid)
            self.assertEqual((m["home"]["goals"], m["home"]["players"][0]["face"], m["home"]["players"][0]["card"]), (2, None, True))
            self.assertEqual(self.call("GET", "/api/data")[1]["site"]["matches"], info["matches"])
            self.assertEqual(self.call("POST", "/api/publish", {})[0], 200)  # másodszorra is megy
            self.assertEqual(self.call("POST", "/api/publish", {}, {"Origin": "http://evil.example"})[0], 403)
        finally:
            self.call("DELETE", f"/api/matches/{mid}")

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
        self.assertEqual(server.guess_users({"home": {"gamer": "player 1"}, "away": {"gamer": None}}), (1, 0))
        self.assertEqual(server.guess_users({"home": {"gamer": None}, "away": {"gamer": "PLAYER 1"}}), (0, 1))
        self.assertEqual(server.guess_users({"home": {"gamer": "ki ez"}, "away": {"gamer": None}}), (None, None))
        self.assertEqual(self.call("DELETE", f"/api/matches/{r['id']}")[0], 200)
        self.assertFalse((server.IMAGES / images[1]).exists())

    def test_players(self):
        self.assertEqual([p["id"] for p in self.call("GET", "/api/data")[1]["players"]], [0, 1])
        self.assertEqual(self.call("DELETE", "/api/players/1")[0], 400)                       # ketten kellenek
        self.assertEqual(self.call("POST", "/api/players", {"name": " "})[0], 400)
        status, r = self.call("POST", "/api/players", {"name": "Harmadik"})
        pid = r["id"]
        self.assertEqual((status, pid > 1), (201, True))
        self.assertEqual(self.call("POST", "/api/players", {"name": "HARMADIK"})[0], 400)
        self.assertEqual(self.call("PUT", f"/api/players/{pid}", {"name": "Harmadik"})[0], 200)
        self.assertEqual(self.call("POST", "/api/matches", match(home_user=pid, away_user=999))[0], 400)
        gamers = {"home": {"team": "A", "goals": 2, "gamer": "Player 1"}, "away": {"team": "B", "goals": 1, "gamer": "Zoli99"}}
        mid = self.call("POST", "/api/matches", match(home_user=pid, away_user=1, **gamers))[1]["id"]
        old = self.call("POST", "/api/matches", match())[1]["id"]                             # kétfős formátum: nincs away_user
        users = {m["id"]: (m["home_user"], m["away_user"]) for m in self.call("GET", "/api/data")[1]["matches"]}
        self.assertEqual((users[mid], users[old]), ((pid, 1), (0, 1)))
        # három embernél a "Player 1" nem árul el semmit, és egy ismert névből nem következik a másik
        self.assertEqual(server.guess_users({"home": {"gamer": "Zoli99"}, "away": {"gamer": "Player 1"}}), (1, None))
        self.assertEqual(server.guess_users({"home": {"gamer": "zoli99"}, "away": {"gamer": "harmadik"}}), (1, pid))
        self.assertEqual(self.call("DELETE", f"/api/players/{pid}")[0], 400)                  # van meccse
        for m in (mid, old):
            self.call("DELETE", f"/api/matches/{m}")
        self.assertEqual(self.call("DELETE", f"/api/players/{pid}")[0], 200)
        self.assertGreater(self.call("POST", "/api/players", {"name": "Negyedik"})[1]["id"], pid)
        self.call("DELETE", f"/api/players/{pid + 1}")

    def test_cups(self):
        ids = [0, 1] + [self.call("POST", "/api/players", {"name": n})[1]["id"] for n in ("Kupás", "Kupátlan")]
        cup = {"name": "Kupa", "format": "final", "start": "2026-12-30T20:00", "players": ids[:3], "legs": 2, "teams": ["A", "B", "C"]}
        bad = [{"name": ""}, {"format": "x"}, {"start": "ma"}, {"players": [0, 1]}, {"players": [0, 1, 1]}, {"players": [0, 1, 999]},
               {"players": "012"}, {"legs": 3}, {"teams": ["A"]}, {"format": "series", "players": [0, 1], "teams": [["A", "B"]]},
               {"format": "series", "players": [0, 1], "teams": ["A", "B", "C"]}]
        for b in bad:
            with self.subTest(b=b):
                self.assertEqual(self.call("POST", "/api/cups", {**cup, **b})[0], 400)
        status, r = self.call("POST", "/api/cups", cup)
        saved = self.call("GET", "/api/data")[1]["cups"]
        self.assertEqual((status, saved), (201, [{**cup, "best": 3, "skip": [], "id": r["id"]}]))
        self.assertEqual(self.call("PUT", f"/api/cups/{r['id']}", {**saved[0], "skip": [7, 7, "x"]})[0], 200)
        self.assertEqual(self.call("GET", "/api/data")[1]["cups"][0]["skip"], [7])
        self.assertEqual(self.call("DELETE", f"/api/players/{ids[2]}")[0], 400)   # kupában szerepel
        self.assertEqual(self.call("DELETE", f"/api/players/{ids[3]}")[0], 200)
        self.assertEqual([self.call("DELETE", f"/api/cups/{r['id']}")[0] for _ in range(2)], [200, 404])
        self.assertEqual(self.call("DELETE", f"/api/players/{ids[2]}")[0], 200)

    def test_tips(self):
        ids = [self.call("POST", "/api/players", {"name": n})[1]["id"] for n in ("Tippes A", "Tippes B")]
        base = {"home_user": ids[0], "away_user": ids[1], "home_team": "A", "away_team": "B", "odds": {"home": 1.5, "draw": 9, "away": 2.754, "goals:0-4": 4, "red": 3}, "lifts": {"goals:0-4|red": 1.5}, "why": ["ok"]}
        for b in ({"away_user": ids[0]}, {"away_user": 999}, {"home_team": ""}, {"odds": {"home": 1, "draw": 9, "away": 2}}, {"odds": None}, {"lifts": {"x|red": 1}}, {"lifts": {"early|red": 9}}, {"odds": {**base["odds"], "goals:1-2": 3}}):
            with self.subTest(b=b):
                self.assertEqual(self.call("POST", "/api/rounds", {**base, **b})[0], 400)
        rid = self.call("POST", "/api/rounds", base)[1]["id"]

        def phone(method, path, body=None, cookie=""):
            c = http.client.HTTPConnection("127.0.0.1", server.PORT, timeout=5)
            c.request(method, path, json.dumps(body) if body is not None else None, {"Host": f"192.168.0.9:{server.PORT}", "Cookie": cookie})
            r = c.getresponse(); raw = r.read(); c.close()
            return r.status, json.loads(raw) if raw and "json" in r.getheader("Content-Type", "") else raw, (r.getheader("Set-Cookie") or "").split(";")[0]
        self.assertEqual(phone("GET", "/api/tipp")[0], 403)
        status, _, key = phone("GET", "/t/" + server.link_key("tip_key"))
        self.assertEqual(status, 302)
        for method, path in (("GET", "/"), ("GET", "/api/data"), ("GET", "/api/export"), ("GET", "/app.js"), ("POST", "/api/rounds"), ("PUT", f"/api/rounds/{rid}"),
                             ("DELETE", "/api/matches/1"), ("DELETE", "/api/tipsters/1"), ("POST", "/api/shutdown"), ("GET", "/images/" + "a" * 32 + ".jpg")):
            with self.subTest(path=path):
                self.assertEqual(phone(method, path, None if method == "GET" else {}, key)[0], 403)
        self.assertEqual(phone("GET", "/tipp", cookie=key)[0], 200)
        self.assertIsNone(phone("GET", "/api/tipp", cookie=key)[1]["url"])
        self.assertEqual(phone("POST", "/api/tipp/join", {"player": "x" * 9000}, key)[0], 400)
        pid = {"tippes b": ids[1], **{n: self.call("POST", "/api/players", {"name": n})[1]["id"] for n in ("Néző", "Másik", "Késő")}}
        join = lambda n: phone("POST", "/api/tipp/join", {"player": pid.get(n, n)}, key)
        who = {n: f"{key}; {join(n)[2]}" for n in ("Néző", "Másik", "tippes b")}
        self.assertEqual([join(x)[0] for x in ("Néző", "Senki", 999, None)], [400] * 4)   # foglalt vagy nem létező profil
        self.assertEqual({p["name"] for p in phone("GET", "/api/tipp", cookie=key)[1]["profiles"] if p["taken"]}, {"Néző", "Másik", "Tippes B"})
        tip = lambda n, pick: phone("POST", "/api/tipp", {"round": rid, "picks": pick if isinstance(pick, list) else [pick]}, who[n])[0]
        self.assertEqual(phone("POST", "/api/tipp", {"round": rid, "picks": ["home"]}, key)[0], 400)   # név nélkül
        self.assertEqual([tip("Néző", []), tip("Néző", ["home", "away"]), tip("Néző", ["red", "red"]), tip("tippes b", ["away", "red"]), tip("Néző", "injury"), tip("Néző", "away"), tip("Néző", "home"), tip("Másik", ["red", "goals:0-4"]), tip("tippes b", "red"), tip("tippes b", "away")], [400] * 5 + [200, 400, 200, 400, 200])
        r = phone("GET", "/api/tipp", cookie=who["Néző"])[1]["rounds"][0]
        self.assertEqual((r["open"], r["mine"]["picks"], [t.get("picks") for t in r["tips"]]), (True, ["away"], [None] * 3))   # nyitva a többiek tippje rejtett
        self.assertEqual(self.call("PUT", f"/api/rounds/{rid}", {"close": True})[0], 200)
        late = join("Késő")[2]
        self.assertEqual(phone("POST", "/api/tipp", {"round": rid, "picks": ["home"]}, f"{key}; {late}")[0], 400)
        # az előző meccs késve mentve nem számít, a következő igen, akkor is, ha a térfelek felcserélődtek
        when = lambda m: (datetime.now() + timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%M")
        mids = [self.call("POST", "/api/matches", match(played_at=when(m), home_user=ids[1], away_user=ids[0], home={"team": "B", "goals": g}, away={"team": "A", "goals": 1}))[1]["id"] for m, g in ((1, 0), (12, 3))]
        data = self.call("GET", "/api/tipp")[1]
        r = data["rounds"][0]
        self.assertEqual((r["played"]["id"], r["played"]["flip"], r["result"]), (mids[1], True, "away"))
        table = {t["name"]: (t["points"], t["hits"], t["tips"]) for t in data["table"]}
        self.assertEqual(table, {"Néző": (2.75, 1, 1), "Másik": (4, 1, 1), "Tippes B": (2.75, 1, 1), "Késő": (0, 0, 0)})
        self.assertEqual(self.call("PUT", f"/api/rounds/{rid}", {"match": mids[0]})[0], 200)   # kézzel átállítva
        self.assertEqual(self.call("GET", "/api/tipp")[1]["rounds"][0]["result"], "home")
        self.assertEqual(self.call("PUT", f"/api/rounds/{rid}", {"match": 999999})[0], 400)
        self.assertEqual(self.call("PUT", f"/api/rounds/{rid}", {"void": True})[0], 200)
        self.assertEqual({t["points"] for t in self.call("GET", "/api/tipp")[1]["table"]}, {0})
        me = next(t["id"] for t in data["table"] if t["name"] == "Néző")
        self.assertEqual((self.call("PUT", f"/api/tipsters/{me}", {})[0], join("Néző")[0]), (200, 200))   # új telefon, régi név
        self.assertIsNone(phone("GET", "/api/tipp", cookie=who["Néző"])[1]["me"])
        self.assertEqual(self.call("DELETE", f"/api/tipsters/{me}")[0], 200)
        self.assertNotIn("token", json.dumps(self.call("GET", "/api/export")[1]))
        for i in mids:
            self.call("DELETE", f"/api/matches/{i}")

    def test_combos(self):
        odds = {"home": 2, "away": 3, "draw": 9, "red": 3, "late": 1.5, "goals:9-": 4, "rout": 10}
        self.assertEqual(server.combo_odds(["home", "red"], odds, {}), 6)
        self.assertEqual(server.combo_odds(["home", "red", "late"], odds, {"late|red": 1.5}), 6)
        self.assertEqual(server.combo_odds(["red", "late"], odds, {"red|late": 3}), 3)   # sosem kevesebb a legnagyobb tagnál
        self.assertEqual(server.combo_odds(["home", "goals:9-", "rout"], odds, {}), server.COMBO_MAX)
        bet = lambda pick, **won: (lambda s: (s["won"], s["gain"]))(server.slip({"pick": pick}, {"odds": odds}, {k: won.get(k) for k in odds}))
        self.assertEqual(bet("home+red", home=True, red=True), (True, 6))
        self.assertEqual(bet("home+red", home=True, red=False), (False, 0))
        self.assertEqual(bet("home+red", home=True), (True, 2))   # a piros nem derült ki, kiesik
        self.assertEqual(bet("red+late"), (None, 0))
        for a, b, no in (("home", "away", True), ("goals:0-4", "goals:9-", True), ("draw", "rout", True), ("red", "late", False), ("home", "goals:9-", False), ("goals:0-4", "yellow:0-1", False)):
            with self.subTest(a=a, b=b):
                self.assertEqual((server.clash(a, b), server.clash(b, a)), (no, no))

    def test_markets(self):
        def won(key, events=(), h=2, a=1, stats=(), **kw):
            goal = lambda side, minute, p, **x: {"type": "goal", "side": side, "minute": minute, "player": p, **x}
            events = [goal(*e[:3], **(e[3] if len(e) > 3 else {})) if isinstance(e, tuple) else e for e in events]
            _, m = server.clean_match(match(home={"team": "A", "goals": h}, away={"team": "B", "goals": a}, events=events, stats=list(stats), **kw))
            return server.market_won(key, m)
        full = [("home", "9", "X"), ("home", "45+2", "X"), ("away", "84", "Y")]
        yellow = {"type": "yellow", "side": "home", "minute": "5", "player": "Z"}
        for args, want in ((("goals:0-4",), True), (("goals:5-6",), False), (("goals:9-", (), 6, 5), True), (("early", full), True), (("late", full), False), (("late", full[:2]), None),
                           (("late", [*full[:2], ("away", "90+4", "Y")]), True), (("penalty", full), False), (("penalty", [*full[:2], ("away", "84", "Y", {"penalty": True})]), True),
                           (("hattrick", full), False), (("hattrick", [*full, ("home", "50", "X")], 3, 1), True), (("hattrick", full[:1]), None), (("zero", (), 3, 0), True), (("rout", (), 5, 1), True), (("rout",), False),
                           (("yellow:0-1", [yellow]), True), (("yellow:4-", [yellow], 2, 1, [{"label": "Sárga lapok", "home": 3, "away": 2}]), True), (("yellow:0-1",), None), (("red", full), False), (("red",), None),
                           (("injury", full), False), (("extra", full), False), (("extra", [*full[:2], ("away", "101", "Y")]), True), (("extra",), None)):
            with self.subTest(args=args):
                self.assertIs(won(*args), want)
        self.assertEqual(set(server.MARKETS), {k for k in server.MARKETS if won(k, full) is not None})

    def test_round_matching(self):
        r = lambda i, at, **kw: {"id": i, "home_user": 0, "away_user": 1, "created": at, "void": False, "match": None, **kw}
        t0 = datetime(2026, 12, 31, 20, 0).timestamp()
        m = lambda i, hhmm, a=0, b=1: {"id": i, "home_user": a, "away_user": b, "played_at": f"2026-12-31T{hhmm}"}
        link = lambda rounds, ms: {k: v["id"] for k, v in server.link_matches(rounds, ms).items()}
        two = [r(1, t0), r(2, t0 + 1200)]
        self.assertEqual(link(two, [m(5, "20:22"), m(6, "20:40", 1, 0)]), {1: 5, 2: 6})   # az első képei a második nyitása után készültek
        self.assertEqual(link(two, [m(4, "20:02"), m(7, "20:15", 0, 2), m(6, "20:40")]), {2: 6})
        self.assertEqual(link([r(1, t0, void=True), r(2, t0 + 1200)], [m(6, "20:40")]), {2: 6})
        self.assertEqual(link([r(1, t0, match=6), r(2, t0 + 1200)], [m(6, "20:40"), m(8, "21:00")]), {1: 6, 2: 8})

    def test_auto_draft(self):
        real, calls = server.extract, []
        match_ = {"home": {"team": "A", "goals": 2}, "away": {"team": "B", "goals": None}}
        server.extract = lambda names: calls.append(names) or match_
        try:
            for _ in range(4):
                self.call("POST", "/api/captures", {"image": JPG})
            group = self.call("GET", "/api/watch")[1]["groups"][0]
            names, at = group["images"], group["at"]
            server.auto_step(at + 60)                         # még jöhet kép ehhez a meccshez
            server.auto_step(at + server.AUTO_WINDOW + 60)    # régi képek
            self.call("PUT", "/api/auto", {"on": False})
            server.auto_step(at + 400)
            self.assertEqual(calls, [])
            self.call("PUT", "/api/auto", {"on": True})
            server.auto_step(at + 400)
            server.auto_step(at + 420)                        # egyszer olvassa ki, nem kétszer
            self.assertEqual(calls, [names])
            draft = self.call("GET", "/api/watch")[1]["groups"][0]["draft"]
            self.assertEqual((draft["status"], draft["title"]), ("done", "A 2 – B ?"))
            self.assertEqual(self.call("GET", f"/api/drafts/{draft['id']}"), (200, match_))
            self.call("DELETE", "/api/captures", {"names": names[:1]})   # egy kép törlésétől nem indul újra
            server.auto_step(at + 440)
            self.assertEqual(len(calls), 1)
            self.call("DELETE", "/api/captures", {"names": names})
            self.assertEqual(self.call("GET", f"/api/drafts/{draft['id']}")[0], 404)
        finally:
            server.extract = real

    def test_auto_failure_not_repeated(self):
        real, calls = server.extract, []
        def fail(names):
            calls.append(names)
            raise server.Bad("nem megy")
        server.extract = fail
        try:
            for _ in range(4):
                self.call("POST", "/api/captures", {"image": JPG})
            group = self.call("GET", "/api/watch")[1]["groups"][0]
            server.auto_step(group["at"] + 400)
            server.auto_step(group["at"] + 420)
            self.assertEqual(len(calls), 1)
            self.assertEqual(self.call("GET", "/api/watch")[1]["groups"][0]["draft"]["error"], "nem megy")
            self.call("DELETE", "/api/captures", {"names": group["images"]})
        finally:
            server.extract = real

    def test_backup(self):
        for day in range(1, 18):
            server.backup(f"2026-01-{day:02}")
        files = sorted(f.name for f in (server.DATA / "backup").iterdir())
        self.assertEqual((len(files), files[-1]), (server.BACKUPS, "fc-2026-01-17.db"))

    def test_art(self):
        self.call("POST", "/api/captures", {"image": JPG})
        name = self.call("GET", "/api/watch")[1]["groups"][0]["images"][-1]
        path = f"/art/{name}-face"
        self.assertEqual(self.call("GET", path)[0], 404)
        self.assertEqual(self.call("PUT", path, {"image": JPG})[0], 200)
        self.assertEqual(self.call("GET", path)[0], 200)
        self.assertEqual(self.call("PUT", f"/art/{name}-rossz", {"image": JPG})[0], 404)
        self.assertEqual(self.call("PUT", f"/art/{'0' * 32}.jpg-face", {"image": JPG})[0], 400)
        self.call("DELETE", "/api/captures", {"names": [name]})
        self.assertEqual(self.call("GET", path)[0], 404)

    def test_bad_requests(self):
        self.assertEqual(self.call("POST", "/api/captures", {"image": "bm9wZQ=="})[0], 400)
        self.assertEqual(self.call("POST", "/api/matches", {"home": 5})[0], 400)
        self.assertEqual(self.call("POST", "/api/extract", {"captures": ["nincs.jpg"]})[0], 400)
        self.assertEqual(self.call("DELETE", "/api/matches/999")[0], 404)


if __name__ == "__main__":
    unittest.main()
