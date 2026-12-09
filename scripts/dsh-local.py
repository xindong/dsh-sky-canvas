#!/usr/bin/env python3
"""Restart only the local sky-canvas DSH profile, from any directory."""
import fcntl
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
import urllib.request
import urllib.error

ROOT = Path(__file__).resolve().parents[1]
DSH = Path.home() / "Documents/deepseek-harness"
CLI = DSH / "apps/cli/lib/bin.js"
NODE = Path("/opt/homebrew/opt/node/bin/node")
RUNTIME = Path.home() / "Library/Logs/dsh-sky-canvas"
LOG = RUNTIME / "dsh.log"
URL = "http://127.0.0.1:5188/"


def matching_processes():
    rows = subprocess.check_output(["ps", "-axo", "uid=,pid=,command="], text=True)
    result = []
    for row in rows.splitlines():
        fields = row.strip().split(None, 2)
        if len(fields) != 3 or int(fields[0]) != os.getuid():
            continue
        command = fields[2].split()
        for entry in (str(CLI), "apps/cli/lib/bin.js"):
            if entry in command:
                i = command.index(entry)
                if command[i + 1:i + 2] == ["sky-canvas"]:
                    result.append(int(fields[1]))
                break
    return result


def main():
    if any(arg not in ("--no-open", "--help", "-h") for arg in sys.argv[1:]):
        sys.exit("用法：dsh-canvas [--no-open]")
    if "--help" in sys.argv[1:] or "-h" in sys.argv[1:]:
        print("用法：dsh-canvas [--no-open]\n关闭 sky-canvas 配置的旧实例，后台启动本地 DSH 并打开浏览器。")
        return
    if not NODE.is_file() or not CLI.is_file():
        sys.exit("找不到本地 Node 或 DSH 构建产物，请检查安装位置。")
    if not (ROOT / "dist/plugin/index.js").is_file():
        sys.exit("缺少画布插件构建产物，请先准备插件 dist。")
    RUNTIME.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (RUNTIME / "restart.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        processes = matching_processes()
        for pid in processes:
            try:
                os.kill(pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        deadline = time.monotonic() + 15
        while set(processes) & set(matching_processes()):
            if time.monotonic() > deadline:
                sys.exit("旧实例尚未退出，已停止重启，避免两个进程同时写数据。")
            time.sleep(0.2)
        env = os.environ.copy()
        env["PATH"] = f"{NODE.parent}:{env.get("PATH", "")}"
        fd = os.open(LOG, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        os.chmod(LOG, 0o600)
        with os.fdopen(fd, "w") as output:
            proc = subprocess.Popen(
                [str(NODE), str(CLI), "sky-canvas", "--host", "127.0.0.1",
                 "--port", "5188", "--no-open"],
                cwd=DSH, env=env, stdin=subprocess.DEVNULL,
                stdout=output, stderr=subprocess.STDOUT, start_new_session=True,
            )
        deadline = time.monotonic() + 45
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                sys.exit(f"DSH 启动失败，查看日志：{LOG}")
            text = LOG.read_text(errors="replace")
            match = re.search(r"dsh web: (http://127\.0\.0\.1:5188/\S*)", text)
            if match:
                try:
                    with urllib.request.urlopen(URL, timeout=2) as response:
                        ready = response.status == 200
                except urllib.error.HTTPError as error:
                    ready = error.code == 401
                except OSError:
                    ready = False
                if ready:
                    if "--no-open" not in sys.argv[1:]:
                        subprocess.run(["open", match.group(1)], check=True)
                    print(f"DSH + 无界画布已启动（PID {proc.pid}）\n{URL}\n日志：{LOG}")
                    return
            time.sleep(0.25)
        sys.exit(f"启动等待超时，进程保留供排查。日志：{LOG}")


if __name__ == "__main__":
    main()
