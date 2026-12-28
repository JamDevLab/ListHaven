"""CalDAV (VTODO) for DAVx5, Tasks.org and Thunderbird: one calendar per list, Basic auth with handle + API token.

Paths: /dav/principals/<user>/, /dav/calendars/<user>/ (home), /dav/calendars/<user>/<list>/, <task>.ics inside it.
Task ids double as resource names; a client's own name and UID are kept in attrs.davName / attrs.icalUid.
"""

from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree as ET

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import Response
from starlette.routing import Match, Route

from listhaven.accounts.tokens import basic_user
from listhaven.caldav.davxml import CS, C, D, el, error, parse_xml, plain, prop_request, removed, response, xml_response
from listhaven.caldav.tasks import Ctx, alive, departed_name, etag, find, list_seq, load, name_of, render, uid_map
from listhaven.caldav.write import delete, put
from listhaven.db import connect

SYNC = "urn:listhaven:sync:"
ALLOW = "OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, REPORT"
METHODS = ["OPTIONS", "GET", "HEAD", "PUT", "DELETE", "PROPFIND", "REPORT"]
CTYPE = "text/calendar; charset=utf-8"
# ---------- properties ----------

def privileges(writable: bool) -> ET.Element:
    names = ["read", "read-current-user-privilege-set", *(["write", "write-content", "bind", "unbind"] if writable else [])]
    return el(D("current-user-privilege-set"), None, *[el(D("privilege"), None, el(D(n))) for n in names])


def task_props(ctx: Ctx, list_id: str, i: str, t: dict, uids: dict[str, str] | None) -> dict:
    shopping = ctx.lists[list_id]["type"] == "shopping"
    return {
        D("resourcetype"): lambda: el(D("resourcetype")),
        D("getetag"): lambda: el(D("getetag"), etag(t)),
        D("getcontenttype"): lambda: el(D("getcontenttype"), f"{CTYPE}; component=VTODO"),
        C("calendar-data"): lambda: el(C("calendar-data"), render(ctx.db, list_id, shopping, i, t, uids).replace("\r\n", "\n")),
        D("current-user-privilege-set"): lambda: privileges(ctx.writable(list_id)),
    }


def calendar_props(ctx: Ctx, list_id: str) -> dict:
    info = ctx.lists[list_id]
    report = lambda *n: el(D("supported-report-set"), None, *[el(D("supported-report"), None, el(D("report"), None, el(t))) for t in n])  # noqa: E731
    return {
        D("resourcetype"): lambda: el(D("resourcetype"), None, el(D("collection")), el(C("calendar"))),
        D("displayname"): lambda: el(D("displayname"), info["name"]),
        C("supported-calendar-component-set"): lambda: el(C("supported-calendar-component-set"), None, el(C("comp"), name="VTODO")),
        f"{{{CS}}}getctag": lambda: el(f"{{{CS}}}getctag", str(list_seq(ctx.db, list_id))),
        D("sync-token"): lambda: el(D("sync-token"), SYNC + str(list_seq(ctx.db, list_id))),
        D("current-user-privilege-set"): lambda: privileges(ctx.writable(list_id)),
        D("supported-report-set"): lambda: report(C("calendar-query"), C("calendar-multiget"), D("sync-collection")),
    }


def principal_props(ctx: Ctx, kind: str) -> dict:
    principal, home = ctx.href("principals", ctx.user), ctx.href("calendars", ctx.user)
    row = ctx.db.execute("SELECT handle, display_name FROM users WHERE id=?", (ctx.user,)).fetchone()
    kinds = {"root": [], "principal": [el(D("principal"))], "home": []}[kind]
    return {
        D("resourcetype"): lambda: el(D("resourcetype"), None, el(D("collection")), *kinds),
        D("displayname"): lambda: el(D("displayname"), row["display_name"] or row["handle"] if kind == "principal" else "ListHaven"),
        D("current-user-principal"): lambda: el(D("current-user-principal"), None, el(D("href"), principal)),
        D("principal-URL"): lambda: el(D("principal-URL"), None, el(D("href"), principal)),
        C("calendar-home-set"): lambda: el(C("calendar-home-set"), None, el(D("href"), home)),
        D("current-user-privilege-set"): lambda: privileges(False),
    }


# ---------- request handling ----------

async def dav(request: Request) -> Response:
    body = await request.body()
    ip = request.client.host if request.client else "unknown"
    return await run_in_threadpool(handle, request.app, request.method, request.url.path, request.headers, body, ip)


async def well_known(request: Request) -> Response:
    return Response(status_code=301, headers={"Location": "/dav/"})


def handle(app, method: str, path: str, headers, body: bytes, ip: str) -> Response:
    db = connect(app.state.db_path)
    try:
        now = app.state.now()
        limiter = app.state.limiter
        auth = headers.get("authorization")
        found = basic_user(db, auth, now)
        if found is None:
            # Counted apart from the sign-in and only against wrong tokens: one phone with a revoked token keeps
            # trying in the background and must not lock out everyone behind the same address.
            ip = f"caldav:{ip}"
            if auth and not limiter.attempt(ip, now):  # a first request without credentials is just the challenge
                return Response("too many failed attempts, try again later", 429)
            return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="ListHaven"'})
        ctx = Ctx(app, db, found[0], found[1], now, headers)
        return route(ctx, method, path, body)
    finally:
        db.close()


def route(ctx: Ctx, method: str, path: str, body: bytes) -> Response:
    base = "/" if path == "/" else "/dav/"
    parts = [p for p in path.split("/") if p][0 if base == "/" else 1 :]
    if method == "OPTIONS":
        return plain(200, {"Allow": ALLOW})
    if parts and parts[0] in ("principals", "calendars") and len(parts) >= 2 and parts[1] != ctx.user:
        return Response(status_code=404)
    if not parts:
        kind, list_id, name = "root", None, None
    elif parts[0] == "principals" and len(parts) == 2:
        kind, list_id, name = "principal", None, None
    elif parts[0] == "calendars" and len(parts) == 2:
        kind, list_id, name = "home", None, None
    elif parts[0] == "calendars" and len(parts) in (3, 4):
        list_id = parts[2]
        if list_id not in ctx.lists:
            return Response(status_code=404)
        kind, name = ("calendar", None) if len(parts) == 3 else ("task", parts[3])
        if name is not None and not name.endswith(".ics"):
            return Response(status_code=404)
    else:
        return Response(status_code=404)
    try:
        if method == "PROPFIND":
            return propfind(ctx, kind, list_id, name, base, body)
        if kind == "calendar" and method == "REPORT":
            return report(ctx, list_id, body)
        if kind == "task" and method in ("GET", "HEAD"):
            return get(ctx, list_id, name)
        if kind == "task" and method == "PUT":
            return put(ctx, list_id, name, body)
        if kind == "task" and method == "DELETE":
            return delete(ctx, list_id, name)
    except ET.ParseError:
        return Response("invalid XML", 400)
    return Response(status_code=405, headers={"Allow": ALLOW})


def propfind(ctx: Ctx, kind: str, list_id: str | None, name: str | None, base: str, body: bytes) -> Response:
    wanted, names_only = prop_request(parse_xml(body))
    depth = ctx.headers.get("depth", "infinity").strip() != "0"
    out: list[ET.Element] = []
    if kind in ("root", "principal", "home"):
        href = "/" if base == "/" else ctx.href(*{"root": (), "principal": ("principals", ctx.user), "home": ("calendars", ctx.user)}[kind])
        out.append(response(href, principal_props(ctx, kind), wanted, names_only))
        if kind == "home" and depth:
            out += [response(ctx.href("calendars", ctx.user, i), calendar_props(ctx, i), wanted, names_only) for i in ctx.lists]
    elif kind == "calendar":
        out.append(response(ctx.href("calendars", ctx.user, list_id), calendar_props(ctx, list_id), wanted, names_only))
        if depth:
            recs = alive(load(ctx.db, list_id))
            uids = uid_map(recs)
            out += [response(ctx.task_href(list_id, name_of(i, t)), task_props(ctx, list_id, i, t, uids), wanted, names_only)
                    for i, t in recs.items()]
    else:
        found = find(ctx.db, list_id, name[:-4])
        if found is None:
            return Response(status_code=404)
        out.append(response(ctx.task_href(list_id, name_of(*found)), task_props(ctx, list_id, *found, None), wanted, names_only))
    return xml_response(el(D("multistatus"), None, *out))


def href_name(ctx: Ctx, list_id: str, href: str) -> str | None:
    p = unquote(urlsplit(href.strip()).path)
    prefix = unquote(ctx.href("calendars", ctx.user, list_id))
    return p[len(prefix) : -4] if p.startswith(prefix) and p.endswith(".ics") and len(p) > len(prefix) + 4 else None


def report(ctx: Ctx, list_id: str, body: bytes) -> Response:
    root = parse_xml(body)
    if root is None:
        return Response("missing body", 400)
    wanted, names_only = prop_request(root)
    uids: dict[str, str] | None = None  # parent UIDs for RELATED-TO; None looks them up one by one

    def item(i: str, t: dict, u: dict[str, str] | None = None) -> ET.Element:
        return response(ctx.task_href(list_id, name_of(i, t)), task_props(ctx, list_id, i, t, u or uids), wanted, names_only)

    if root.tag == C("calendar-query"):
        # shortcut: only the component filter is honoured (VTODO or nothing); time-range and prop filters return everything.
        comps = [c.get("name") for c in root.iterfind(f".//{C('comp-filter')}") if c.get("name") != "VCALENDAR"]
        if comps and comps[0].upper() != "VTODO":
            return xml_response(el(D("multistatus")))
        recs = alive(load(ctx.db, list_id))
        uids = uid_map(recs)
        return xml_response(el(D("multistatus"), None, *[item(i, t) for i, t in recs.items()]))
    if root.tag == C("calendar-multiget"):
        recs = alive(load(ctx.db, list_id))
        uids = uid_map(recs)
        by_name = {name_of(i, t): (i, t) for i, t in recs.items()}
        by_name.update({i: (i, t) for i, t in recs.items() if i not in by_name})
        out = []
        for href in dict.fromkeys(h.text or "" for h in root.iterfind(D("href"))):  # each once, or a small request gets a huge answer
            n = href_name(ctx, list_id, href)
            out.append(item(*by_name[n]) if n in by_name else removed(href))
        return xml_response(el(D("multistatus"), None, *out))
    if root.tag == D("sync-collection"):
        return sync_collection(ctx, list_id, (root.findtext(D("sync-token")) or "").strip(), item)
    return error(403, "supported-report")


def sync_collection(ctx: Ctx, list_id: str, token: str, item) -> Response:
    cur = list_seq(ctx.db, list_id)
    since = 0
    if token:
        try:
            since = int(token.removeprefix(SYNC)) if token.startswith(SYNC) else -1
        except ValueError:
            since = -1
        if since < 0 or since > cur:  # ahead of the list: the server went back to a backup
            return error(403, "valid-sync-token")
    out: list[ET.Element] = []
    if since == cur:
        pass
    elif since == 0:
        recs = alive(load(ctx.db, list_id))
        uids = uid_map(recs)
        out = [item(i, t, uids) for i, t in recs.items()]
    else:
        ids = {r[0] for r in ctx.db.execute(
            "SELECT entity_id FROM fields WHERE entity='tasks' AND scope_list_id=? AND seq>?", (list_id, since))}
        left = {r[0] for r in ctx.db.execute("SELECT entity_id FROM departures WHERE list_id=? AND seq>?", (list_id, since))}
        recs = load(ctx.db, list_id, sorted(ids | left))
        live = alive(recs)
        for i in sorted(ids | left):
            if i in live:
                out.append(item(i, live[i]))
            else:  # deleted, or moved to another list
                out.append(removed(ctx.task_href(list_id, name_of(i, recs[i]) if i in recs else departed_name(ctx.db, i))))
    return xml_response(el(D("multistatus"), None, *out, el(D("sync-token"), SYNC + str(cur))))


def get(ctx: Ctx, list_id: str, name: str) -> Response:
    found = find(ctx.db, list_id, name[:-4])
    if found is None:
        return Response(status_code=404)
    shopping = ctx.lists[list_id]["type"] == "shopping"
    return Response(render(ctx.db, list_id, shopping, *found), headers={"ETag": etag(found[1]), "DAV": "1, 3, calendar-access"}, media_type=CTYPE)


class RootPropfind(Route):
    """Matches only PROPFIND on "/", so GET / still reaches the frontend (or a plain 404 without one)."""

    def __init__(self, path: str, endpoint) -> None:
        super().__init__(path, endpoint, methods=["PROPFIND"])

    def matches(self, scope):
        return super().matches(scope) if scope.get("method") == "PROPFIND" else (Match.NONE, {})


def register(app) -> None:
    """Routes before the frontend mount at "/", which would otherwise answer (or 405) these paths."""
    app.router.add_route("/.well-known/caldav", well_known, methods=[*METHODS, "POST"])
    app.router.add_route("/dav", dav, methods=METHODS)
    app.router.add_route("/dav/{rest:path}", dav, methods=METHODS)
    app.router.routes.append(RootPropfind("/", dav))  # clients that start at the root
