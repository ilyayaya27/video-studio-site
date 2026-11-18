#!/usr/bin/env python3
"""Publish only schedule fields to the Sites calendar. Run on music-pi."""
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

SITE = "https://eyecatcher-studio.glowingflame1.chatgpt.site/api/schedule"
RESULTS = "https://eyecatcher-studio.glowingflame1.chatgpt.site/api/booking-preview-results"
PRIVATE_ORIGIN = "https://music-pi.tailc44843.ts.net:8447"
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


def process_requests(entries):
    results = []
    client = build_opener(ProxyHandler({}), NoRedirect())
    for entry in entries[:4]:
        booking = {
            key: entry[key]
            for key in ("serviceId", "durationMinutes", "startsAt", "idempotencyKey")
        }
        booking.update(
            customerName="Борис Доу",
            customerPhone="+70000000000",
            customerTelegram="sample_booking",
        )
        request = Request(
            "http://127.0.0.1:3100/api/booking-preview",
            method="POST",
            data=json.dumps(booking).encode(),
            headers={
                "Host": PRIVATE_ORIGIN.removeprefix("https://"),
                "Origin": PRIVATE_ORIGIN,
                "Content-Type": "application/json",
            },
        )
        try:
            with client.open(request, timeout=4) as response:
                body = json.load(response)
                status = 201
        except HTTPError as error:
            if error.code not in (400, 404, 409):
                continue
            body = json.load(error)
            status = error.code
        results.append({"id": booking["idempotencyKey"], "status": status, "body": body})
    return results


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
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "User-Agent": "eyecatcher-calendar/1.0",
    }
    request = Request(
        SITE,
        method="PUT",
        data=body,
        headers={**headers, "X-Booking-Preview": "1"},
    )
    publisher = build_opener(NoRedirect())
    with publisher.open(request, timeout=12) as response:
        if response.status == 200:
            entries = json.load(response)["requests"]
        elif response.status == 204:
            entries = []  # An older Sites deployment returns only an acknowledgement.
        else:
            raise RuntimeError("Schedule upload was not accepted")
    results = process_requests(entries)
    if results:
        request = Request(RESULTS, method="POST", data=json.dumps(results).encode(), headers=headers)
        with publisher.open(request, timeout=9) as response:
            if response.status != 204:
                raise RuntimeError("Booking preview results were not accepted")
    print("Public studio calendar refreshed.")


if __name__ == "__main__":
    main()
