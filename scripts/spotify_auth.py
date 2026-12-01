#!/usr/bin/env python3
"""One-time Spotify setup. Run this yourself, on your own Mac:

    python3 scripts/spotify_auth.py

Before running it:
  1. Go to https://developer.spotify.com/dashboard and create an app
     (any name; tick "Web API").
  2. In the app's settings, add this Redirect URI exactly:
         http://127.0.0.1:8888/callback
  3. Keep the app's Client ID and Client Secret handy.

What it does: asks for the Client ID and Secret (the secret is hidden as you type),
opens Spotify in your browser so you can approve read-only access to your
listening history, then stores all three values as GitHub repository secrets with
the `gh` CLI. Nothing is printed or written to disk.
"""

import base64
import getpass
import http.server
import json
import secrets
import subprocess
import sys
import urllib.parse
import urllib.request
import webbrowser

REPO = "SahanaJaha/SahanaJaha.github.io"
REDIRECT = "http://127.0.0.1:8888/callback"
SCOPES = "user-read-recently-played user-top-read"


def main():
    cid = input("Spotify Client ID: ").strip()
    secret = getpass.getpass("Spotify Client Secret (hidden): ").strip()
    state = secrets.token_urlsafe(16)
    url = "https://accounts.spotify.com/authorize?" + urllib.parse.urlencode(
        {"client_id": cid, "response_type": "code", "redirect_uri": REDIRECT, "scope": SCOPES, "state": state}
    )

    result = {}

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            if q.get("state", [""])[0] == state:
                result["code"] = q.get("code", [None])[0]
                result["error"] = q.get("error", [None])[0]
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<h2 style='font-family:sans-serif'>Done. You can close this tab.</h2>")

        def log_message(self, *a):
            pass

    print("\nOpening Spotify in your browser to approve access…")
    webbrowser.open(url)
    with http.server.HTTPServer(("127.0.0.1", 8888), Handler) as srv:
        while "code" not in result:
            srv.handle_request()

    if not result.get("code"):
        sys.exit(f"Spotify did not grant access ({result.get('error')}).")

    auth = base64.b64encode(f"{cid}:{secret}".encode()).decode()
    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token",
        data=urllib.parse.urlencode(
            {"grant_type": "authorization_code", "code": result["code"], "redirect_uri": REDIRECT}
        ).encode(),
        headers={"Authorization": f"Basic {auth}", "Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        refresh = json.load(r)["refresh_token"]

    for name, value in [
        ("SPOTIFY_CLIENT_ID", cid),
        ("SPOTIFY_CLIENT_SECRET", secret),
        ("SPOTIFY_REFRESH_TOKEN", refresh),
    ]:
        subprocess.run(["gh", "secret", "set", name, "--repo", REPO], input=value.encode(), check=True)
        print(f"✓ saved {name}")

    print("\nAll set. Start the first sync with:\n  gh workflow run spotify.yml --repo " + REPO)


if __name__ == "__main__":
    main()
