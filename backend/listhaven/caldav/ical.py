"""Minimal iCalendar (RFC 5545) text: folding, TEXT escaping, content lines of one VTODO. No dependency."""

Prop = tuple[str, dict[str, str], str]  # (NAME, {PARAM: value}, raw value)


def escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\r\n", "\n").replace("\r", "\n").replace("\n", "\\n")


def unescape(s: str) -> str:
    out, i = [], 0
    while i < len(s):
        if s[i] == "\\" and i + 1 < len(s):
            out.append("\n" if s[i + 1] in "nN" else s[i + 1])
            i += 2
        else:
            out.append(s[i])
            i += 1
    return "".join(out)


def split_list(s: str) -> list[str]:
    """Splits a TEXT list (CATEGORIES) at unescaped commas, then unescapes the parts."""
    parts, cur, i = [], "", 0
    while i < len(s):
        if s[i] == "\\" and i + 1 < len(s):
            cur += s[i : i + 2]
            i += 2
        elif s[i] == ",":
            parts.append(cur)
            cur, i = "", i + 1
        else:
            cur += s[i]
            i += 1
    return [unescape(p).strip() for p in [*parts, cur] if p.strip()]


def fold(line: str) -> str:
    """Lines longer than 75 octets continue on a line starting with a space; never splits a UTF-8 character."""
    out, cur, size = [], "", 0
    for ch in line:
        n = len(ch.encode())
        if size + n > (75 if not out else 74):
            out.append(cur)
            cur, size = "", 0
        cur += ch
        size += n
    out.append(cur)
    return "\r\n ".join(out)


def unfold(text: str) -> list[str]:
    lines: list[list[str]] = []  # joined at the end: adding to a long string copies it every time
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if raw[:1] in (" ", "\t") and lines:
            lines[-1].append(raw[1:])
        elif raw:
            lines.append([raw])
    return ["".join(parts) for parts in lines]


def _split_outside_quotes(s: str, sep: str, limit: int = -1) -> list[str]:
    parts, cur, quoted = [], "", False
    for ch in s:
        if ch == '"':
            quoted = not quoted
        if ch == sep and not quoted and (limit < 0 or len(parts) < limit):
            parts.append(cur)
            cur = ""
        else:
            cur += ch
    return [*parts, cur]


def parse_line(line: str) -> Prop | None:
    head_value = _split_outside_quotes(line, ":", 1)
    if len(head_value) != 2:
        return None
    name, *params = _split_outside_quotes(head_value[0], ";")
    return name.upper(), {k.upper(): v.strip('"') for k, _, v in (p.partition("=") for p in params)}, head_value[1]


def parse_vtodo(text: str) -> list[Prop]:
    """The properties of the first VTODO (sub-components such as VALARM are skipped); ValueError without one."""
    props: list[Prop] = []
    depth = 0  # 0 outside, 1 in VTODO, more in nested components
    started = False
    for line in unfold(text):
        p = parse_line(line)
        if p is None:
            continue
        name, _, value = p
        if name == "BEGIN":
            if depth == 0 and value.upper() == "VTODO" and not started:
                depth, started = 1, True
            elif depth >= 1:
                depth += 1
        elif name == "END":
            if depth == 1:
                break
            depth = max(depth - 1, 0)
        elif depth == 1:
            props.append(p)
    if not started:
        raise ValueError("no VTODO")
    return props


def build(props: list[tuple[str, str]]) -> str:
    """A VCALENDAR with one VTODO from (name-with-params, value) pairs, CRLF line ends."""
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ListHaven//EN", "BEGIN:VTODO"]
    lines += [fold(f"{k}:{v}") for k, v in props]
    return "\r\n".join([*lines, "END:VTODO", "END:VCALENDAR", ""])
