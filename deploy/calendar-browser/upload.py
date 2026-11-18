"""Send an authenticated calendar update from a disposable browser session."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from urllib.request import urlopen

import websocket

ORIGIN = "https://eyecatcher-studio.glowingflame1.chatgpt.site"


def wait_for(check, timeout=10):
    stop = monotonic() + timeout
    while monotonic() < stop:
        result = check()
        if result:
            return result
        sleep(0.15)
    raise TimeoutError("Chromium did not reach the expected state")


def upload(payload):
    with TemporaryDirectory() as profile:
        browser = subprocess.Popen(
            [
                "chromium-headless-shell", "--no-sandbox", "--disable-gpu",
                "--disable-background-networking", "--disable-dev-shm-usage",
                "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0",
                f"--user-data-dir={profile}", "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            port_file = Path(profile) / "DevToolsActivePort"
            wait_for(port_file.exists)
            port = port_file.read_text().splitlines()[0]
            with urlopen(f"http://127.0.0.1:{port}/json/list", timeout=3) as response:
                pages = json.load(response)
            address = next(page["webSocketDebuggerUrl"] for page in pages if page["type"] == "page")
            with websocket.create_connection(address, timeout=12, suppress_origin=True) as channel:
                sequence = 0

                def call(method, **params):
                    nonlocal sequence
                    sequence += 1
                    channel.send(json.dumps({"id": sequence, "method": method, "params": params}))
                    while True:
                        message = json.loads(channel.recv())
                        if message.get("id") == sequence:
                            if "error" in message:
                                raise RuntimeError(f"Browser action failed: {method}")
                            return message["result"]

                call("Page.navigate", url=ORIGIN)

                def ready():
                    result = call(
                        "Runtime.evaluate",
                        expression="location.origin === " + json.dumps(ORIGIN)
                        + " && document.readyState !== 'loading' && !document.title.includes('Cloudflare')",
                        returnByValue=True,
                    )
                    return result.get("result", {}).get("value") is True

                wait_for(ready)
                arguments = json.dumps([payload["body"], payload["token"]])
                expression = """(async ([body, token]) => {
                  const response = await fetch('/api/schedule', {
                    method: 'PUT', body, redirect: 'error',
                    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
                  });
                  return response.status;
                })(""" + arguments + ")"
                result = call("Runtime.evaluate", expression=expression, awaitPromise=True, returnByValue=True)
                status = result.get("result", {}).get("value")
                if status != 204:
                    raise RuntimeError(f"Calendar upload returned HTTP {status}")
        finally:
            browser.terminate()
            try:
                browser.wait(timeout=4)
            except subprocess.TimeoutExpired:
                browser.kill()
                browser.wait()


if __name__ == "__main__":
    upload(json.load(sys.stdin))
