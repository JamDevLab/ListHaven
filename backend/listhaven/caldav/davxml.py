"""WebDAV XML: building elements, multistatus responses and reading requests."""

import re
from xml.etree import ElementTree as ET

from starlette.responses import Response

DAV, CAL, CS = "DAV:", "urn:ietf:params:xml:ns:caldav", "http://calendarserver.org/ns/"
for prefix, ns in (("D", DAV), ("C", CAL), ("CS", CS)):
    ET.register_namespace(prefix, ns)

_NOT_XML = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")  # one such character in a title would break the whole answer


def D(n: str) -> str:
    return f"{{{DAV}}}{n}"


def C(n: str) -> str:
    return f"{{{CAL}}}{n}"


def el(tag: str, text: str | None = None, *kids: ET.Element, **attrs: str) -> ET.Element:
    e = ET.Element(tag, attrs)
    e.text = text and _NOT_XML.sub("", text)
    e.extend(kids)
    return e


def xml_response(root: ET.Element, status: int = 207) -> Response:
    body = ET.tostring(root, encoding="utf-8", xml_declaration=True)
    return Response(body, status, {"DAV": "1, 3, calendar-access"}, media_type="application/xml; charset=utf-8")


def error(status: int, tag: str | None = None, ns: str = DAV) -> Response:
    return xml_response(el(D("error"), None, *([el(f"{{{ns}}}{tag}")] if tag else [])), status)


def plain(status: int, headers: dict[str, str] | None = None) -> Response:
    return Response(status_code=status, headers={"DAV": "1, 3, calendar-access", **(headers or {})})


def prop_request(root: ET.Element | None) -> tuple[list[str] | None, bool]:
    """(requested property tags, or None for all; propname only)."""
    prop = root.find(D("prop")) if root is not None else None
    if root is not None and root.find(D("propname")) is not None:
        return None, True
    # Each once: a repeated calendar-data would multiply the answer.
    return (list(dict.fromkeys(c.tag for c in prop)) if prop is not None else None), False


def response(href: str, props: dict, wanted: list[str] | None, names_only: bool = False) -> ET.Element:
    ok: list[ET.Element] = []
    missing: list[ET.Element] = []
    for tag in wanted if wanted is not None else [t for t in props if t != C("calendar-data")]:
        value = props[tag]() if tag in props else None
        (ok if value is not None else missing).append(el(tag) if names_only or value is None else value)
    stats = [el(D("propstat"), None, el(D("prop"), None, *ps), el(D("status"), st))
             for ps, st in ((ok, "HTTP/1.1 200 OK"), (missing, "HTTP/1.1 404 Not Found")) if ps]
    return el(D("response"), None, el(D("href"), href), *stats)


def removed(href: str) -> ET.Element:
    return el(D("response"), None, el(D("href"), href), el(D("status"), "HTTP/1.1 404 Not Found"))


def parse_xml(body: bytes) -> ET.Element | None:
    return ET.fromstring(body) if body.strip() else None
