#!/usr/bin/env python3
"""claude-for-zen-host — native messaging host for the Claude for Zen extension. Zen starts it itself (runtime.connectNative("claude_for_zen"))
and it lives while the browser is open. Listens on the unix socket $XDG_RUNTIME_DIR/claude-for-zen/zen.sock: MCP servers (claude-for-zen-mcp.py,
one per Claude session) write a request there as a JSON line {tool, args}; the host forwards it to the extension
and returns the reply as a single line. No dependencies.
"""
import itertools
import json
import os
import socket
import struct
import sys
import threading

RUN = os.path.join(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"), "claude-for-zen")
SOCK = os.path.join(RUN, "zen.sock")
IN, OUT = sys.stdin.buffer, sys.stdout.buffer
lock = threading.Lock()
waiting = {}                 # id -> (Event, [reply])
ids = itertools.count(1)
state = {"version": None}


def log(*a):
    print("claude-for-zen-host:", *a, file=sys.stderr, flush=True)


def send_ext(obj):
    b = json.dumps(obj, ensure_ascii=False).encode()
    with lock:
        OUT.write(struct.pack("<I", len(b)) + b)
        OUT.flush()


def read_ext():
    while True:
        h = IN.read(4)
        if len(h) < 4:
            return
        n = struct.unpack("<I", h)[0]
        msg = json.loads(IN.read(n))
        if msg.get("hello"):
            state["version"] = msg.get("version")
            log("extension connected, version", state["version"])
            continue
        w = waiting.pop(msg.get("id"), None)
        if w:
            w[1].append(msg)
            w[0].set()


def serve(conn):
    with conn:
        f = conn.makefile("rwb")
        for line in f:
            try:
                req = json.loads(line)
                i = next(ids)
                ev, box = threading.Event(), []
                waiting[i] = (ev, box)
                send_ext({"id": i, "tool": req.get("tool"), "args": req.get("args") or {}})
                if ev.wait(req.get("timeout", 90)):
                    res = box[0]
                else:
                    waiting.pop(i, None)
                    res = {"error": "the extension did not reply in time"}
            except Exception as e:  # noqa: BLE001
                res = {"error": f"host: {e}"}
            f.write((json.dumps(res, ensure_ascii=False) + "\n").encode())
            f.flush()


def main():
    os.makedirs(RUN, mode=0o700, exist_ok=True)
    try:
        os.unlink(SOCK)
    except FileNotFoundError:
        pass
    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(SOCK)
    os.chmod(SOCK, 0o600)
    ino = os.stat(SOCK).st_ino
    srv.listen(8)
    log("listening on", SOCK)

    def accept():
        while True:
            c, _ = srv.accept()
            threading.Thread(target=serve, args=(c,), daemon=True).start()

    threading.Thread(target=accept, daemon=True).start()
    try:
        read_ext()           # stdin closed — Zen quit or disabled the extension
    finally:
        try:
            if os.stat(SOCK).st_ino == ino:      # the socket wasn't taken over by a second host
                os.unlink(SOCK)
        except OSError:
            pass
        log("exit")


if __name__ == "__main__":
    main()
