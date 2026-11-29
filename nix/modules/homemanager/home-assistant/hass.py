import json
import os
import sys
import urllib.error
import urllib.request

from websockets.sync.client import connect

USAGE = """usage:
  hass ws TYPE [JSON|-]          send a websocket command, print its result
  hass api METHOD PATH [JSON|-]  call the REST API under /api/
  hass template TEMPLATE         render a Jinja template

JSON is the message body without "type"/"id"; "-" reads it from stdin.
Server: $HASS_SERVER (default https://juanibiapina.mywire.org).
Token: $HASS_TOKEN or ~/.config/home-assistant/token."""


def server():
    return os.environ.get("HASS_SERVER", "https://juanibiapina.mywire.org").rstrip("/")


def token():
    if os.environ.get("HASS_TOKEN"):
        return os.environ["HASS_TOKEN"]
    path = os.path.join(
        os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config")),
        "home-assistant",
        "token",
    )
    try:
        with open(path) as f:
            return f.read().strip()
    except FileNotFoundError:
        sys.exit(f"hass: no token in $HASS_TOKEN or {path}")


def body(arg):
    if arg is None:
        return None
    return json.load(sys.stdin) if arg == "-" else json.loads(arg)


def ws(kind, data):
    url = server().replace("https://", "wss://").replace("http://", "ws://")
    with connect(url + "/api/websocket", max_size=None) as conn:
        json.loads(conn.recv())
        conn.send(json.dumps({"type": "auth", "access_token": token()}))
        if json.loads(conn.recv())["type"] != "auth_ok":
            sys.exit("hass: authentication failed")
        conn.send(json.dumps({"id": 1, "type": kind, **(data or {})}))
        while True:
            msg = json.loads(conn.recv())
            if msg.get("id") == 1 and msg["type"] == "result":
                break
    if not msg["success"]:
        print(json.dumps(msg["error"], indent=2), file=sys.stderr)
        sys.exit(1)
    return msg["result"]


def api(method, path, data):
    req = urllib.request.Request(
        server() + "/api/" + path.lstrip("/"),
        method=method.upper(),
        data=None if data is None else json.dumps(data).encode(),
        headers={
            "Authorization": "Bearer " + token(),
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req) as resp:
            text = resp.read().decode()
    except urllib.error.HTTPError as err:
        sys.exit(f"hass: HTTP {err.code}: {err.read().decode()}")
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return text


def main(args):
    if len(args) >= 2 and args[0] == "ws":
        result = ws(args[1], body(args[2] if len(args) > 2 else None))
    elif len(args) >= 3 and args[0] == "api":
        result = api(args[1], args[2], body(args[3] if len(args) > 3 else None))
    elif len(args) == 2 and args[0] == "template":
        result = api("POST", "template", {"template": args[1]})
    else:
        sys.exit(USAGE)
    print(result if isinstance(result, str) else json.dumps(result, indent=2))


main(sys.argv[1:])
