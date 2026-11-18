#!/usr/bin/env python3
"""Publish only schedule fields to the Sites calendar. Run on music-pi."""
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

SITE = "https://eyecatcher-studio.glowingflame1.chatgpt.site/api/schedule"
SQL = """
SELECT json_build_object(
  'generatedAt', now(),
  'catalog', json_build_object(
    'resourceLabel', (SELECT label FROM studio_resources WHERE id = 'main'),
    'services', COALESCE((
      SELECT json_agg(json_build_object(
        'id', id, 'name', name, 'description', description, 'priceRub', price_rub,
        'minDurationMinutes', min_duration_minutes, 'maxDurationMinutes', max_duration_minutes,
        'stepMinutes', step_minutes, 'bufferMinutes', buffer_minutes
      ) ORDER BY created_at, id)
      FROM studio_services WHERE resource_id = 'main' AND active
    ), '[]'::json),
    'hours', (SELECT json_agg(json_build_object(
      'weekday', weekday,
      'opensAt', to_char(opens_at, 'HH24:MI'),
      'closesAt', to_char(closes_at, 'HH24:MI')
    ) ORDER BY weekday) FROM studio_weekly_hours WHERE resource_id = 'main')
  ),
  'busy', COALESCE((
    SELECT json_agg(json_build_object('startsAt', starts_at, 'blockedUntil', blocked_until)
      ORDER BY starts_at)
    FROM studio_reservations
    WHERE resource_id = 'main' AND status = 'confirmed'
      AND blocked_until > now() AND starts_at <= now() + interval '61 days'
  ), '[]'::json)
)
"""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def upload_in_browser(body, token):
    # Sites also accepts updates from an ordinary browser session.
    subprocess.run(
        [
            "podman", "run", "--rm", "--pull=never", "--read-only",
            "--tmpfs", "/tmp:rw,nosuid,nodev,size=128m", "--env", "HOME=/tmp",
            "--cap-drop=all", "--security-opt=no-new-privileges",
            "--memory=384m", "--cpus=1", "--pids-limit=128", "-i",
            "localhost/eyecatcher-calendar-browser:trixie",
        ],
        input=json.dumps({"body": body.decode(), "token": token}).encode(),
        timeout=32,
        check=True,
    )


def main():
    token_path = Path(os.environ["CREDENTIALS_DIRECTORY"]) / "calendar-token"
    token = token_path.read_text().strip()
    if not re.fullmatch(r"[a-f0-9]{64}", token):
        raise ValueError("Invalid calendar key")
    snapshot = subprocess.check_output(
        [
            "podman", "exec", "eyecatcher-db", "psql", "-XAt",
            "-v", "ON_ERROR_STOP=1", "-U", "eyecatcher", "-d", "eyecatcher",
            "-c", SQL,
        ],
        timeout=10,
    )
    body = json.dumps(json.loads(snapshot), ensure_ascii=False).encode()
    request = Request(
        SITE,
        method="PUT",
        data=body,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "eyecatcher-calendar/1.0",
        },
    )
    try:
        with build_opener(NoRedirect()).open(request, timeout=12) as response:
            if response.status != 204:
                raise RuntimeError("Schedule upload was not accepted")
    except HTTPError as error:
        if error.code != 403:
            raise
        upload_in_browser(body, token)
    print("Public studio calendar refreshed.")


if __name__ == "__main__":
    main()
