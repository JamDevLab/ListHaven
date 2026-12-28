"""CalDAV: discovery, properties, reports, PUT/DELETE rules, iCalendar text. Real accounts, Basic auth with API tokens."""

import base64
import sqlite3
from xml.etree import ElementTree as ET

import pytest

from listhaven.caldav import ical, mapping
from test_accounts import API, MINUTE, Server
from test_api import ch

D, C, CS = "{DAV:}", "{urn:ietf:params:xml:ns:caldav}", "{http://calendarserver.org/ns/}"


def basic(handle, token):
    return {"Authorization": "Basic " + base64.b64encode(f"{handle}:{token}".encode()).decode()}


class Dav:
    def __init__(self, srv, handle, token, user_id):
        self.srv, self.handle, self.token, self.uid = srv, handle, token, user_id
        self.web = srv.client()

    def __call__(self, method, path, body=None, **headers):
        return self.web.request(method, path, content=body, headers={**basic(self.handle, self.token), **headers}, follow_redirects=False)

    @property
    def home(self):
        return f"/dav/calendars/{self.uid}/"

    def cal(self, list_id="l1"):
        return f"{self.home}{list_id}/"


def multistatus(r):
    assert r.status_code == 207, r.text
    root = ET.fromstring(r.content)
    out = {}
    for resp in root.findall(f"{D}response"):
        href = resp.findtext(f"{D}href")
        props = {}
        for ps in resp.findall(f"{D}propstat"):
            status = ps.findtext(f"{D}status")
            for p in ps.find(f"{D}prop"):
                props[p.tag] = (status.split()[1], p)
        out[href] = props or resp.findtext(f"{D}status")
    return out, root


def propfind(dav, path, props, depth="0"):
    body = "<D:propfind xmlns:D='DAV:' xmlns:C='urn:ietf:params:xml:ns:caldav' xmlns:CS='http://calendarserver.org/ns/'><D:prop>" + "".join(
        f"<{p}/>" for p in props) + "</D:prop></D:propfind>"
    return dav("PROPFIND", path, body, Depth=depth)


def todo(uid="u1", summary="Milk", extra=""):
    return f"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\nBEGIN:VTODO\r\nUID:{uid}\r\nSUMMARY:{summary}\r\n{extra}END:VTODO\r\nEND:VCALENDAR\r\n"


@pytest.fixture
def env(tmp_path):
    srv = Server(tmp_path)
    srv.setup_admin()
    uid = srv.web.get(f"{API}/me").json()["id"]
    tok = srv.web.post(f"{API}/me/tokens", json={"name": "dav", "readOnly": False}).json()["token"]
    ro = srv.web.post(f"{API}/me/tokens", json={"name": "ro", "readOnly": True}).json()["token"]
    srv.web.post(f"{API}/sync/push", json={"changes": [
        ch("lists", "l1", "name", "Groceries"), ch("lists", "l1", "listType", "shopping"),
        ch("lists", "l2", "name", "Chores"), ch("lists", "l2", "listType", "todo"),
        ch("tasks", "t1", "listId", "l1"), ch("tasks", "t1", "title", "Mehl"), ch("tasks", "t1", "position", "a0"),
        ch("tasks", "t1", "attrs.quantity", 1.5), ch("tasks", "t1", "attrs.unit", "kg"), ch("tasks", "t1", "attrs.category", "Vorrat"),
        ch("tasks", "t1", "note", "a,b;c\nline2"), ch("tasks", "t1", "dueDate", "2026-12-01"), ch("tasks", "t1", "dueTime", "09:30"),
        ch("tasks", "t1", "icon", "flour"), ch("tasks", "t1", "createdAt", "2026-01-02T03:04:05.000Z"),
        ch("tasks", "t2", "listId", "l2"), ch("tasks", "t2", "title", "Sweep"), ch("tasks", "t2", "position", "a0"),
        ch("tasks", "t2", "done", True), ch("tasks", "t2", "doneAt", "2026-02-03T04:05:06.000Z"),
        ch("tasks", "t2", "rrule", "FREQ=WEEKLY;BYDAY=MO"),
        ch("tasks", "t3", "listId", "l2"), ch("tasks", "t3", "title", "Gone"), ch("tasks", "t3", "deleted", True),
    ]})
    # Bob owns l3 and shares it as viewer
    bob = srv.client()
    srv.register(bob, srv.invite()["token"])
    bob_id = bob.get(f"{API}/me").json()["id"]
    bob_tok = bob.post(f"{API}/me/tokens", json={"name": "dav", "readOnly": False}).json()["token"]
    bob.post(f"{API}/sync/push", json={"changes": [ch("lists", "l3", "name", "Bob's"), ch("lists", "l3", "listType", "todo"),
                                                  ch("tasks", "t4", "listId", "l3"), ch("tasks", "t4", "title", "Secret")]})
    db = sqlite3.connect(srv.db_path)
    db.execute("INSERT INTO memberships VALUES ('l3', ?, 'viewer')", (uid,))
    db.commit()
    srv.dav = Dav(srv, "admin", tok, uid)
    srv.ro = Dav(srv, "admin", ro, uid)
    srv.bob = Dav(srv, "bob", bob_tok, bob_id)
    srv.db = db
    return srv


def pull_fields(srv, since):
    r = srv.web.get(f"{API}/sync/pull", params={"since": since}).json()
    return {(c["id"], c["field"]) for c in r["changes"] if c["entity"] == "tasks"}, r["cursor"]


def cursor(srv):
    return srv.web.get(f"{API}/sync/pull").json()["cursor"]


def test_discovery_chain(env):
    d = env.dav
    r = env.web.get("/.well-known/caldav", follow_redirects=False)
    assert r.status_code == 301 and r.headers["location"] == "/dav/"
    for start in ("/dav/", "/"):  # the root answers too, for clients that begin there
        res, _ = multistatus(propfind(d, start, ["D:current-user-principal"]))
        principal = res[start][D + "current-user-principal"][1].findtext(f"{D}href")
        assert principal == f"/dav/principals/{d.uid}/"
    res, _ = multistatus(propfind(d, principal, ["C:calendar-home-set", "D:resourcetype", "D:displayname"]))
    assert res[principal][C + "calendar-home-set"][1].findtext(f"{D}href") == d.home
    assert res[principal][D + "displayname"][1].text == "The Admin"
    assert res[principal][D + "resourcetype"][1].find(f"{D}principal") is not None
    res, _ = multistatus(propfind(d, d.home, ["D:resourcetype", "D:displayname"], depth="1"))
    assert set(res) == {d.home, d.cal("l1"), d.cal("l2"), d.cal("l3")}  # not Bob's other lists, there are none
    assert res[d.cal("l1")][D + "displayname"][1].text == "Groceries"
    assert d("OPTIONS", "/dav/").headers["DAV"] == "1, 3, calendar-access"
    allow = d("OPTIONS", d.cal()).headers["Allow"]
    assert all(m in allow for m in ("PROPFIND", "REPORT", "PUT", "DELETE", "GET"))
    assert d("PROPFIND", f"/dav/principals/{env.bob.uid}/", "", Depth="0").status_code == 404  # not yours


def test_calendar_properties_and_privileges(env):
    d = env.dav
    props = ["D:resourcetype", "C:supported-calendar-component-set", "CS:getctag", "D:sync-token", "D:current-user-privilege-set", "D:nope"]
    res, _ = multistatus(propfind(d, d.cal(), props))
    p = res[d.cal()]
    assert p[D + "resourcetype"][1].find(f"{C}calendar") is not None
    assert [c.get("name") for c in p[C + "supported-calendar-component-set"][1]] == ["VTODO"]
    assert p[CS + "getctag"][1].text.isdigit() and p[D + "sync-token"][1].text.startswith("urn:listhaven:sync:")
    assert p[D + "nope"][0] == "404"
    assert p[D + "resourcetype"][0] == "200"

    def privs(dav, path):
        r, _ = multistatus(propfind(dav, path, ["D:current-user-privilege-set"]))
        return {x[0].tag.replace(D, "") for x in r[path][D + "current-user-privilege-set"][1]}

    assert "write" in privs(d, d.cal())
    assert "write" not in privs(d, d.cal("l3"))  # viewer
    assert "write" not in privs(env.ro, d.cal())  # read-only token
    ctag = p[CS + "getctag"][1].text
    assert d("PUT", d.cal() + "new.ics", todo("new")).status_code == 201
    res, _ = multistatus(propfind(d, d.cal(), ["CS:getctag"]))
    assert res[d.cal()][CS + "getctag"][1].text != ctag


def test_auth_401_and_rate_limit(env):
    anon = env.client()
    r = anon.request("PROPFIND", "/dav/")
    assert r.status_code == 401 and r.headers["www-authenticate"] == 'Basic realm="ListHaven"'
    assert env.dav.web.request("PROPFIND", "/dav/", headers=basic("admin", "lh_wrong")).status_code == 401
    assert env.dav.web.request("PROPFIND", "/dav/", headers=basic("bob", env.dav.token)).status_code == 401
    assert env.dav.web.request("GET", "/dav/", headers={"Authorization": "Bearer x"}).status_code == 401
    for _ in range(4):
        env.dav.web.request("PROPFIND", "/dav/", headers=basic("admin", "lh_wrong"))
    wrong = lambda: env.dav.web.request("PROPFIND", "/dav/", headers=basic("admin", "lh_wrong")).status_code  # noqa: E731
    assert wrong() == 429
    assert env.dav("PROPFIND", "/dav/", "", Depth="0").status_code == 207  # the right token still works
    env.clock[0] += 16 * MINUTE
    assert wrong() == 401


def test_get_resource(env):
    r = env.dav("GET", env.dav.cal() + "t1.ics")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar") and r.headers["etag"].startswith('"')
    lines = r.text.split("\r\n")
    assert lines[:4] == ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ListHaven//EN", "BEGIN:VTODO"]
    for want in ("UID:t1", "SUMMARY:1½ kg Mehl", "DESCRIPTION:a\\,b\\;c\\nline2", "DUE:20261201T093000", "STATUS:NEEDS-ACTION",
                 "CATEGORIES:Vorrat", "CREATED:20260102T030405Z"):
        assert want in lines, want
    assert "ICON" not in r.text and "flour" not in r.text
    r2 = env.dav("GET", env.dav.cal("l2") + "t2.ics")
    for want in ("STATUS:COMPLETED", "COMPLETED:20260203T040506Z", "RRULE:FREQ=WEEKLY;BYDAY=MO"):
        assert want in r2.text.split("\r\n")
    assert "CATEGORIES" not in r2.text  # only shopping lists
    assert env.dav("GET", env.dav.cal("l2") + "t3.ics").status_code == 404  # deleted
    assert env.dav("GET", env.dav.cal("l2") + "t1.ics").status_code == 404  # other list
    assert env.dav("GET", env.dav.cal("zz") + "t1.ics").status_code == 404


def test_calendar_query_and_multiget(env):
    d = env.dav
    body = ("<C:calendar-query xmlns:D='DAV:' xmlns:C='urn:ietf:params:xml:ns:caldav'><D:prop><D:getetag/><C:calendar-data/></D:prop>"
            "<C:filter><C:comp-filter name='VCALENDAR'><C:comp-filter name='VTODO'/></C:comp-filter></C:filter></C:calendar-query>")
    res, _ = multistatus(d("REPORT", d.cal("l2"), body))
    assert list(res) == [d.cal("l2") + "t2.ics"]  # the deleted t3 is not listed
    assert "SUMMARY:Sweep" in res[d.cal("l2") + "t2.ics"][C + "calendar-data"][1].text
    events = body.replace("VTODO", "VEVENT")
    assert multistatus(d("REPORT", d.cal("l2"), events))[0] == {}
    mg = ("<C:calendar-multiget xmlns:D='DAV:' xmlns:C='urn:ietf:params:xml:ns:caldav'><D:prop><D:getetag/><C:calendar-data/></D:prop>"
          f"<D:href>{d.cal()}t1.ics</D:href><D:href>{d.cal()}nope.ics</D:href></C:calendar-multiget>")
    res, _ = multistatus(d("REPORT", d.cal(), mg))
    assert "SUMMARY:1½ kg Mehl" in res[d.cal() + "t1.ics"][C + "calendar-data"][1].text
    assert res[d.cal() + "nope.ics"] == "HTTP/1.1 404 Not Found"
    listing, _ = multistatus(propfind(d, d.cal(), ["D:getetag", "D:getcontenttype"], depth="1"))
    assert set(listing) == {d.cal(), d.cal() + "t1.ics"}
    assert listing[d.cal() + "t1.ics"][D + "getetag"][1].text == res[d.cal() + "t1.ics"][D + "getetag"][1].text


def sync(d, token="", list_id="l2"):
    body = f"<D:sync-collection xmlns:D='DAV:'><D:sync-token>{token}</D:sync-token><D:sync-level>1</D:sync-level><D:prop><D:getetag/></D:prop></D:sync-collection>"
    r = d("REPORT", d.cal(list_id), body)
    if r.status_code != 207:
        return r, None, None
    res, root = multistatus(r)
    return res, root.findtext(f"{D}sync-token"), root


def test_sync_collection_changes_and_deletions(env):
    d = env.dav
    res, token, _ = sync(d)
    assert list(res) == [d.cal("l2") + "t2.ics"] and token.startswith("urn:listhaven:sync:")
    res, same, _ = sync(d, token)
    assert res == {} and same == token  # nothing new
    assert d("PUT", d.cal("l2") + "n1.ics", todo("n1", "Mop")).status_code == 201
    assert d("DELETE", d.cal("l2") + "t2.ics").status_code == 204
    res, token2, _ = sync(d, token)
    assert res[d.cal("l2") + "n1.ics"][D + "getetag"][0] == "200"
    assert res[d.cal("l2") + "t2.ics"] == "HTTP/1.1 404 Not Found"
    assert token2 != token
    r, _, _ = sync(d, "urn:listhaven:sync:99999999")
    assert r.status_code == 403 and ET.fromstring(r.content).find(f"{D}valid-sync-token") is not None
    assert sync(d, "garbage")[0].status_code == 403
    # a task moved to another list shows up as removed here
    env.web.post(f"{API}/sync/push", json={"changes": [ch("tasks", "n1", "listId", "l1", hlc="001700000000000:00009:aaa")]})
    res, _, _ = sync(d, token2)
    assert res[d.cal("l2") + "n1.ics"] == "HTTP/1.1 404 Not Found"


def test_put_new_uses_valid_name_as_id_and_goes_on_top(env):
    d = env.dav
    since = cursor(env)
    extra = ("DESCRIPTION:Two\\nlines\\, ok\r\nDUE;VALUE=DATE:20261224\r\nRRULE:FREQ=DAILY\r\n")
    r = d("PUT", d.cal("l2") + "abc-123.ics", todo("abc-123", "Dust", extra), **{"If-None-Match": "*"})
    assert r.status_code == 201 and r.headers["etag"]
    g = d("GET", d.cal("l2") + "abc-123.ics")
    assert g.headers["etag"] == r.headers["etag"]
    assert "SUMMARY:Dust" in g.text and "DUE;VALUE=DATE:20261224" in g.text and "DESCRIPTION:Two\\nlines\\, ok" in g.text
    fields, _ = pull_fields(env, since)
    assert ("abc-123", "title") in fields and ("abc-123", "createdBy") in fields and ("abc-123", "attrs.davName") not in fields
    tasks = env.web.get(f"{API}/sync/pull").json()["changes"]
    pos = {c["id"]: c["value"] for c in tasks if c["field"] == "position"}
    assert pos["abc-123"] < pos["t2"]  # on top
    row = [c for c in tasks if c["id"] == "abc-123" and c["field"] == "createdBy"][0]
    assert row["value"] == d.uid and row["hlc"].endswith(":caldav")


def test_put_new_with_foreign_name_keeps_mapping(env):
    d = env.dav
    name = "Tasks.org 4711@x"
    r = d("PUT", d.cal("l2") + "Tasks.org%204711@x.ics", todo("8a0e-ff Weird UID", "Wash"))
    assert r.status_code == 201
    listing, _ = multistatus(propfind(d, d.cal("l2"), ["D:getetag"], depth="1"))
    href = [h for h in listing if "Tasks.org" in h]
    assert href == [d.cal("l2") + "Tasks.org%204711@x.ics"]
    g = d("GET", href[0])
    assert g.status_code == 200 and "UID:8a0e-ff Weird UID" in g.text
    row = env.db.execute("SELECT entity_id, field, value FROM fields WHERE field IN ('attrs.davName', 'attrs.icalUid')").fetchall()
    assert {(f, v) for _, f, v in row} == {("attrs.davName", f'"{name}"'), ("attrs.icalUid", '"8a0e-ff Weird UID"')}
    assert len(row[0][0]) == 36  # a generated uuid is the task id
    assert d("DELETE", href[0]).status_code == 204
    assert d("GET", href[0]).status_code == 404


def test_put_update_writes_only_changed_fields(env):
    d = env.dav
    g = d("GET", d.cal() + "t1.ics")
    since = cursor(env)
    # the same data again: no write at all
    r = d("PUT", d.cal() + "t1.ics", g.text, **{"If-Match": g.headers["etag"]})
    assert r.status_code == 204 and r.headers["etag"] == g.headers["etag"]
    assert pull_fields(env, since)[0] == set()
    # a new note only
    r = d("PUT", d.cal() + "t1.ics", g.text.replace("DESCRIPTION:a\\,b\\;c\\nline2", "DESCRIPTION:changed"))
    assert r.status_code == 204 and r.headers["etag"] != g.headers["etag"]
    assert pull_fields(env, since)[0] == {("t1", "note")}  # the title summary was unchanged: quantity and unit stay
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "t1"}
    assert t["attrs.quantity"] == 1.5 and t["attrs.unit"] == "kg" and t["icon"] == "flour" and t["title"] == "Mehl"
    # completing sets done, doneAt, doneBy; the due time goes when DUE is a date
    since = cursor(env)
    body = g.text.replace("STATUS:NEEDS-ACTION", "STATUS:COMPLETED").replace("DUE:20261201T093000", "DUE;VALUE=DATE:20261202")
    assert d("PUT", d.cal() + "t1.ics", body).status_code == 204
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "t1"}
    assert t["done"] is True and t["doneBy"] == d.uid and t["doneAt"].startswith("2023-11-14") and t["dueDate"] == "2026-12-02"
    assert t["dueTime"] is None
    assert "STATUS:COMPLETED" in d("GET", d.cal() + "t1.ics").text
    assert d("PUT", d.cal() + "t1.ics", body.replace("STATUS:COMPLETED", "STATUS:NEEDS-ACTION")).status_code == 204
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "t1"}
    assert t["done"] is False and t["doneAt"] is None


def test_shopping_quantity_roundtrip_and_categories(env):
    d = env.dav
    assert d("PUT", d.cal() + "q1.ics", todo("q1", "½ kg Zucker", "CATEGORIES:Vorrat,Other\r\n")).status_code == 201
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "q1"}
    assert (t["title"], t["attrs.quantity"], t["attrs.unit"], t["attrs.category"]) == ("Zucker", 0.5, "kg", "Vorrat")
    g = d("GET", d.cal() + "q1.ics").text
    assert "SUMMARY:½ kg Zucker" in g and "CATEGORIES:Vorrat" in g
    assert d("PUT", d.cal() + "q1.ics", todo("q1", "3 Eier")).status_code == 204
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "q1"}
    assert (t["title"], t["attrs.quantity"], t["attrs.unit"], t["attrs.category"]) == ("Eier", 3, None, None)
    assert d("PUT", d.cal() + "q1.ics", todo("q1", "Eier bio")).status_code == 204
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "q1"}
    assert (t["title"], t["attrs.quantity"]) == ("Eier bio", None)
    # todo lists take the text as it is and ignore CATEGORIES
    assert d("PUT", d.cal("l2") + "q2.ics", todo("q2", "3 Eier", "CATEGORIES:X\r\n")).status_code == 201
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "q2"}
    assert t["title"] == "3 Eier" and "attrs.quantity" not in t and "attrs.category" not in t


def test_quantity_helpers():
    assert mapping.parse_leading_quantity("1 1/2 kg Mehl") == (1.5, "kg", "Mehl")
    assert mapping.parse_leading_quantity("0,5 l Milch") == (0.5, "l", "Milch")
    assert mapping.parse_leading_quantity("2½ Äpfel") == (2.5, None, "Äpfel")
    assert mapping.parse_leading_quantity("Brot") == (None, None, "Brot")
    assert mapping.parse_leading_quantity("1/0 x") == (None, None, "1/0 x")
    assert [mapping.format_quantity(n) for n in (0.5, 1.5, 2, 0.333, 1.25, 0.1)] == ["½", "1½", "2", "⅓", "1¼", "0.1"]


def test_put_due_forms_and_utc_conversion(env, monkeypatch):
    import time
    monkeypatch.setenv("TZ", "Europe/Berlin")
    time.tzset()
    try:
        d = env.dav
        for uid, due, want in [("a1", "DUE;TZID=America/New_York:20261201T080000", ("2026-12-01", "08:00")),
                               ("a2", "DUE:20261201T080000Z", ("2026-12-01", "09:00")),
                               ("a3", "DUE:20261201T233000Z", ("2026-12-02", "00:30")),
                               ("a4", "DUE;VALUE=DATE:20261201", ("2026-12-01", None))]:
            assert d("PUT", d.cal("l2") + f"{uid}.ics", todo(uid, "x", due + "\r\n")).status_code == 201
            t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == uid}
            assert (t["dueDate"], t.get("dueTime")) == want, uid
    finally:
        monkeypatch.undo()
        time.tzset()


def test_subtasks_via_related_to(env):
    d = env.dav
    assert d("PUT", d.cal("l2") + "child.ics", todo("child", "Child", "RELATED-TO:t2\r\n")).status_code == 201
    assert "RELATED-TO:t2" in d("GET", d.cal("l2") + "child.ics").text
    t = {c["field"]: c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "child"}
    assert t["parentId"] == "t2"
    # a parent that is itself a subtask, or in another list, is ignored; RELTYPE=SIBLING is no parent
    assert d("PUT", d.cal("l2") + "g.ics", todo("g", "Deep", "RELATED-TO:child\r\n")).status_code == 201
    assert d("PUT", d.cal("l2") + "h.ics", todo("h", "Other", "RELATED-TO:t1\r\n")).status_code == 201
    assert d("PUT", d.cal("l2") + "i.ics", todo("i", "Sib", "RELATED-TO;RELTYPE=SIBLING:t2\r\n")).status_code == 201
    pulled = env.web.get(f"{API}/sync/pull").json()["changes"]
    assert not [c for c in pulled if c["id"] in ("g", "h", "i") and c["field"] == "parentId"]
    # dropping RELATED-TO un-nests
    assert d("PUT", d.cal("l2") + "child.ics", todo("child", "Child")).status_code == 204
    assert [c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["id"] == "child" and c["field"] == "parentId"] == [None]


def test_if_match_and_if_none_match(env):
    d = env.dav
    url = d.cal() + "t1.ics"
    et = d("GET", url).headers["etag"]
    assert d("PUT", url, todo("t1", "A"), **{"If-Match": '"0"'}).status_code == 412
    assert d("PUT", url, todo("t1", "A"), **{"If-None-Match": "*"}).status_code == 412
    assert d("PUT", d.cal() + "none.ics", todo("none", "A"), **{"If-Match": et}).status_code == 412
    assert d("DELETE", url, **{"If-Match": '"0"'}).status_code == 412
    assert d("GET", url).headers["etag"] == et  # nothing was written
    assert d("PUT", url, todo("t1", "A"), **{"If-Match": et}).status_code == 204
    assert d("PUT", url, todo("t1", "B"), **{"If-Match": et}).status_code == 412  # stale now
    assert d("PUT", url, "garbage").status_code == 403  # valid-calendar-data


def test_delete(env):
    d = env.dav
    since = cursor(env)
    assert d("DELETE", d.cal("l2") + "t2.ics").status_code == 204
    assert pull_fields(env, since)[0] == {("t2", "deleted")}
    assert d("GET", d.cal("l2") + "t2.ics").status_code == 404
    assert d("DELETE", d.cal("l2") + "t2.ics").status_code == 404
    assert multistatus(propfind(d, d.cal("l2"), ["D:getetag"], depth="1"))[0].keys() == {d.cal("l2")}


def test_viewer_and_read_only_token_cannot_write(env):
    d, ro = env.dav, env.ro
    for dav, list_id, name in ((d, "l3", "t4"), (ro, "l1", "t1")):
        assert dav("PUT", dav.cal(list_id) + "x.ics", todo("x")).status_code == 403
        assert dav("PUT", dav.cal(list_id) + f"{name}.ics", todo(name, "Changed")).status_code == 403
        assert dav("DELETE", dav.cal(list_id) + f"{name}.ics").status_code == 403
        assert dav("GET", dav.cal(list_id) + f"{name}.ics").status_code == 200
    assert "SUMMARY:Secret" in d("GET", d.cal("l3") + "t4.ics").text


def test_put_shows_up_in_sync_pull_and_live_event(env):
    d = env.dav
    seen = []
    env.app.state.hub.notify = lambda users: seen.append(users)
    env.app.state.hub._queues[d.uid]  # defaultdict: makes the user "connected"
    since = cursor(env)
    assert d("PUT", d.cal("l2") + "p1.ics", todo("p1", "Pulled")).status_code == 201
    pulled = env.web.get(f"{API}/sync/pull", params={"since": since}).json()["changes"]
    assert {c["field"]: c["value"] for c in pulled if c["id"] == "p1"}["title"] == "Pulled"
    assert seen and d.uid in seen[0]


def test_other_users_data_is_not_reachable(env):
    d = env.dav
    assert d("GET", f"/dav/calendars/{env.bob.uid}/l3/t4.ics").status_code == 404
    assert env.bob("GET", f"/dav/calendars/{env.bob.uid}/l1/t1.ics").status_code == 404
    assert d("PUT", f"/dav/calendars/{d.uid}/l3/x.ics", todo("x")).status_code == 403


def test_ical_folding_and_escaping_roundtrip():
    text = "Zeile; mit, Komma\\Backslash\nund ä ö ü € " + "ö" * 100
    assert ical.unescape(ical.escape(text)) == text
    line = "SUMMARY:" + ical.escape(text)
    folded = ical.fold(line)
    for part in folded.split("\r\n"):
        assert len(part.encode()) <= 75
        part.encode().decode()  # no split inside a multibyte character
    assert ical.unfold(folded) == [line]
    ics = ical.build([("UID", "u"), ("SUMMARY", ical.escape(text)), ("X-LONG", "y" * 200)])
    props = ical.parse_vtodo(ics)
    assert [(n, v) for n, _, v in props if n == "SUMMARY"] == [("SUMMARY", ical.escape(text))]
    assert ical.split_list("a\\,b,c,,d\\;e") == ["a,b", "c", "d;e"]
    p = ical.parse_vtodo("BEGIN:VCALENDAR\nBEGIN:VTODO\nDUE;TZID=\"A:B\";VALUE=DATE-TIME:20260101T000000\nBEGIN:VALARM\nSUMMARY:no\nEND:VALARM\nSUMMARY:yes\nEND:VTODO\nEND:VCALENDAR")
    assert p == [("DUE", {"TZID": "A:B", "VALUE": "DATE-TIME"}, "20260101T000000"), ("SUMMARY", {}, "yes")]
    with pytest.raises(ValueError):
        ical.parse_vtodo("BEGIN:VCALENDAR\nEND:VCALENDAR")


def test_static_frontend_mount_does_not_swallow_dav(tmp_path, monkeypatch):
    (tmp_path / "www").mkdir()
    (tmp_path / "www" / "index.html").write_text("<h1>app</h1>")
    monkeypatch.setenv("LISTHAVEN_STATIC", str(tmp_path / "www"))
    srv = Server(tmp_path)
    assert srv.web.get("/").text == "<h1>app</h1>"
    assert srv.web.request("PROPFIND", "/").status_code == 401  # reaches CalDAV
    assert srv.web.get("/.well-known/caldav", follow_redirects=False).status_code == 301
    assert srv.web.request("PROPFIND", "/dav/").status_code == 401


def test_python_caldav_client_interop(env):
    """A real client library against a live server: discovery, create, edit, complete."""
    import threading
    import time

    import uvicorn

    caldav = pytest.importorskip("caldav")
    server = uvicorn.Server(uvicorn.Config(env.app, host="127.0.0.1", port=0, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    while not server.started:
        time.sleep(0.02)
    try:
        port = server.servers[0].sockets[0].getsockname()[1]
        with caldav.DAVClient(url=f"http://127.0.0.1:{port}/dav/", username="admin", password=env.dav.token) as client:
            calendars = {str(c.name): c for c in client.principal().calendars()}
            assert {"Groceries", "Chores"} <= set(calendars)
            cal = calendars["Chores"]
            assert [str(t.icalendar_component["SUMMARY"]) for t in cal.todos(include_completed=True)] == ["Sweep"]
            todo = cal.add_todo(summary="Buy milk")
            todo.icalendar_component["SUMMARY"] = "Buy oat milk"
            todo.save()
            todo.complete()
            done = {str(t.icalendar_component["SUMMARY"]): str(t.icalendar_component["STATUS"]) for t in cal.todos(include_completed=True)}
            assert done == {"Sweep": "COMPLETED", "Buy oat milk": "COMPLETED"}
    finally:
        server.should_exit = True
        thread.join(5)
    titles = {c["value"] for c in env.web.get(f"{API}/sync/pull").json()["changes"] if c["field"] == "title"}
    assert "Buy oat milk" in titles
