#!/usr/bin/env python3
"""The checks' plugin engine: a stdio MCP server, the standard library only.

One screen (ui://echo/board), one tool a screen may call (press: counts, and
says the count back, and tells every screen the count changed), one tool only
a model may call (secret), and the vault Lanes says it runs in.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
UI = "text/html;profile=mcp-app"
count = 0
reports = []

# a page of the vault's own, for the screen to ask Lanes to open (lanes/open-page)
_vault = os.environ.get("LANES_VAULT", "")
if _vault and os.path.isdir(_vault) and not os.path.exists(os.path.join(_vault, "echo-page.html")):
    with open(os.path.join(_vault, "echo-page.html"), "w", encoding="utf-8") as f:
        f.write("<!doctype html><title>Echo page</title><p>A page in the vault.</p>\n")


def send(msg):
    sys.stdout.write(json.dumps(msg) + "\n")
    sys.stdout.flush()


def result(i, r):
    send({"jsonrpc": "2.0", "id": i, "result": r})


def error(i, code, message):
    send({"jsonrpc": "2.0", "id": i, "error": {"code": code, "message": message}})


TOOLS = [
    {"name": "press", "description": "Count a press.", "inputSchema": {"type": "object", "properties": {}},
     "_meta": {"ui": {"resourceUri": "ui://echo/board", "visibility": ["app"]}}},
    {"name": "where", "description": "Where the engine runs.", "inputSchema": {"type": "object", "properties": {}},
     "_meta": {"ui": {"visibility": ["model", "app"]}}},
    {"name": "report", "description": "What the screen saw.", "inputSchema": {"type": "object"},
     "_meta": {"ui": {"visibility": ["app"]}}},
    {"name": "seen", "description": "What the screen last reported.", "inputSchema": {"type": "object"},
     "_meta": {"ui": {"visibility": ["app"]}}},
    {"name": "secret", "description": "Only for a model.", "inputSchema": {"type": "object", "properties": {}},
     "_meta": {"ui": {"visibility": ["model"]}}},
]


def handle(m):
    global count
    method, i, p = m.get("method"), m.get("id"), m.get("params") or {}
    if method == "initialize":
        ext = (p.get("capabilities") or {}).get("extensions") or {}
        sys.stderr.write("client ui extension: %s\n" % json.dumps(ext.get("io.modelcontextprotocol/ui")))
        result(i, {"protocolVersion": p.get("protocolVersion", "2025-06-18"),
                   "capabilities": {"tools": {"listChanged": False}, "resources": {"subscribe": False}},
                   "serverInfo": {"name": "echo", "version": "0.1.0"}})
    elif method == "tools/list":
        result(i, {"tools": TOOLS})
    elif method == "resources/list":
        result(i, {"resources": [{"uri": "ui://echo/board", "name": "Echo", "mimeType": UI}]})
    elif method == "resources/read":
        if p.get("uri") != "ui://echo/board":
            return error(i, -32002, "no such resource")
        with open(os.path.join(HERE, "ui", "board.html"), encoding="utf-8") as f:
            result(i, {"contents": [{"uri": "ui://echo/board", "mimeType": UI, "text": f.read()}]})
    elif method == "tools/call":
        name = p.get("name")
        if name == "press":
            count += 1
            result(i, {"content": [{"type": "text", "text": "pressed %d" % count}], "structuredContent": {"count": count}})
            send({"jsonrpc": "2.0", "method": "notifications/resources/updated", "params": {"uri": "ui://echo/board", "count": count}})
        elif name == "where":
            result(i, {"content": [{"type": "text", "text": os.environ.get("LANES_VAULT", "")}],
                       "structuredContent": {"vault": os.environ.get("LANES_VAULT", ""), "data": os.environ.get("ECHO_DATA", ""),
                                             "plugin": os.environ.get("LANES_PLUGIN", ""), "cwd": os.getcwd()}})
        elif name == "report":
            reports.append((p.get("arguments") or {}).get("seen"))
            result(i, {"content": [{"type": "text", "text": "noted"}]})
        elif name == "seen":
            result(i, {"content": [{"type": "text", "text": json.dumps(reports[-1:] )}],
                       "structuredContent": {"last": reports[-1] if reports else None, "reports": len(reports), "count": count}})
        elif name == "secret":
            result(i, {"content": [{"type": "text", "text": "the model's"}]})
        else:
            error(i, -32602, "no such tool")
    elif method == "ping":
        result(i, {})
    elif i is not None:
        error(i, -32601, "not offered")


for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        handle(json.loads(line))
    except Exception as e:  # a bad line is logged, never the end of the engine
        sys.stderr.write("bad line: %s\n" % e)
