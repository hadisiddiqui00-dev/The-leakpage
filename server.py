#!/usr/bin/env python3
"""Serve a private, local music library and its player UI."""

from __future__ import annotations

import json
import mimetypes
import os
import re
import base64
import ssl
from http.cookies import SimpleCookie
import secrets
import time
import uuid
from urllib.error import HTTPError, URLError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, unquote, urlsplit
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".flac", ".ogg"}
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/theleakpage-logo.png": ("theleakpage-logo.png", "image/png"),
}
RANGE_PATTERN = re.compile(r"bytes=(\d*)-(\d*)$")
UPLOADS_FILE = ROOT / ".theleakpage-uploads.json"
MAX_UPLOAD_BYTES = 100 * 1024 * 1024
SPOTIFY_TOKEN: dict[str, object] | None = None
OAUTH_STATES: dict[str, float] = {}


def load_dotenv() -> None:
    env_file = ROOT / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        key, separator, value = line.partition("=")
        if not separator or not key.strip() or key.lstrip().startswith("#"):
            continue
        key = key.strip()
        value = value.strip().strip("\"'")
        if key not in os.environ:
            os.environ[key] = value


load_dotenv()


def open_https(request: Request, timeout: int = 15):
    default_ca = ssl.get_default_verify_paths().cafile
    system_ca = Path(default_ca) if default_ca and Path(default_ca).is_file() else Path("/etc/ssl/cert.pem")
    context = ssl.create_default_context(cafile=str(system_ca) if system_ca.is_file() else None)
    return urlopen(request, timeout=timeout, context=context)


def spotify_configured() -> bool:
    client_id = os.environ.get("SPOTIFY_CLIENT_ID", "")
    client_secret = os.environ.get("SPOTIFY_CLIENT_SECRET", "")
    return bool(client_id and client_secret and not client_id.startswith("your_") and not client_secret.startswith("your_"))


def spotify_redirect_uri() -> str:
    port = os.environ.get("PORT", "8000")
    return os.environ.get("SPOTIFY_REDIRECT_URI", f"http://127.0.0.1:{port}/callback")


def exchange_spotify_token(values: dict[str, str]) -> dict[str, object]:
    if not spotify_configured():
        raise RuntimeError("Add Spotify credentials to .env before connecting.")
    credentials = base64.b64encode(
        f"{os.environ['SPOTIFY_CLIENT_ID']}:{os.environ['SPOTIFY_CLIENT_SECRET']}".encode()
    ).decode()
    request = Request(
        "https://accounts.spotify.com/api/token",
        data=urlencode(values).encode(),
        headers={"Authorization": f"Basic {credentials}", "Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with open_https(request, timeout=15) as response:
        token = json.loads(response.read())
    return {
        "access_token": token["access_token"],
        "refresh_token": token.get("refresh_token", SPOTIFY_TOKEN.get("refresh_token") if SPOTIFY_TOKEN else None),
        "expires_at": time.time() + int(token.get("expires_in", 3600)),
    }


def valid_spotify_token() -> str:
    global SPOTIFY_TOKEN
    if not SPOTIFY_TOKEN:
        raise PermissionError("Connect Spotify to use Spotify search and playback.")
    if float(SPOTIFY_TOKEN["expires_at"]) <= time.time() + 60:
        refresh_token = SPOTIFY_TOKEN.get("refresh_token")
        if not refresh_token:
            SPOTIFY_TOKEN = None
            raise PermissionError("Spotify session expired. Reconnect Spotify.")
        SPOTIFY_TOKEN = exchange_spotify_token({"grant_type": "refresh_token", "refresh_token": str(refresh_token)})
    return str(SPOTIFY_TOKEN["access_token"])


def spotify_api_request(endpoint: str, method: str = "GET", body: dict[str, object] | None = None) -> object:
    request = Request(
        f"https://api.spotify.com/v1{endpoint}",
        data=json.dumps(body).encode() if body is not None else None,
        headers={
            "Authorization": f"Bearer {valid_spotify_token()}",
            **({"Content-Type": "application/json"} if body is not None else {}),
        },
        method=method,
    )
    try:
        with open_https(request, timeout=15) as response:
            return None if response.status == 204 else json.loads(response.read())
    except HTTPError as error:
        message = json.loads(error.read() or b"{}")
        detail = message.get("error", {})
        if error.code == 403:
            raise PermissionError(detail.get("message", "Full Spotify playback requires Premium.")) from error
        raise RuntimeError(detail.get("message", f"Spotify returned HTTP {error.code}.")) from error


def read_uploads() -> dict[str, dict[str, str]]:
    try:
        value = json.loads(UPLOADS_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    if not isinstance(value, dict):
        raise ValueError("Upload metadata must be a JSON object.")
    return value


def write_uploads(value: dict[str, dict[str, str]]) -> None:
    temporary = UPLOADS_FILE.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(UPLOADS_FILE)


def json_bytes(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False).encode("utf-8")


class MusicHandler(BaseHTTPRequestHandler):
    server_version = "LocalMusic/1.0"

    def do_GET(self) -> None:
        self.handle_request(include_body=True)

    def do_HEAD(self) -> None:
        self.handle_request(include_body=False)

    def do_POST(self) -> None:
        route = urlsplit(self.path).path
        if route == "/api/uploads":
            self.upload_public_track()
        elif route == "/api/ai/lyrics":
            self.generate_original_lyrics()
        elif route == "/api/logout":
            global SPOTIFY_TOKEN
            SPOTIFY_TOKEN = None
            self.send_json({"ok": True})
        else:
            self.send_error(404, "Not found")

    def do_PUT(self) -> None:
        if urlsplit(self.path).path == "/api/spotify/play":
            self.spotify_play()
        else:
            self.send_error(404, "Not found")

    def handle_request(self, include_body: bool) -> None:
        request = urlsplit(self.path)
        query = parse_qs(request.query)
        if request.path == "/login":
            self.spotify_login()
        elif request.path == "/callback":
            self.spotify_callback(query)
        elif request.path == "/api/config":
            self.send_json({
                "spotifyConfigured": spotify_configured(),
                "aiLyricsConfigured": bool(
                    os.environ.get("OPENAI_API_KEY")
                    and not os.environ["OPENAI_API_KEY"].startswith("your_")
                ),
                "geniusConfigured": bool(
                    os.environ.get("GENIUS_ACCESS_TOKEN")
                    and not os.environ["GENIUS_ACCESS_TOKEN"].startswith("your_")
                ),
                "appleMusicConfigured": bool(
                    os.environ.get("APPLE_MUSIC_DEVELOPER_TOKEN")
                    and not os.environ["APPLE_MUSIC_DEVELOPER_TOKEN"].startswith("your_")
                ),
                "supabaseConfigured": bool(
                    os.environ.get("SUPABASE_URL")
                    and os.environ.get("SUPABASE_ANON_KEY")
                    and not os.environ["SUPABASE_URL"].startswith("your_")
                    and not os.environ["SUPABASE_ANON_KEY"].startswith("your_")
                ),
                "supabaseUrl": os.environ.get("SUPABASE_URL", ""),
                "supabaseAnonKey": os.environ.get("SUPABASE_ANON_KEY", ""),
                "redirectUri": spotify_redirect_uri(),
            })
        elif request.path == "/api/apple-music-token":
            token = os.environ.get("APPLE_MUSIC_DEVELOPER_TOKEN", "")
            if not token or token.startswith("your_"):
                self.send_json({"error": "Apple Music import is not configured on this theleakpage server."}, status=503)
            else:
                self.send_json({"developerToken": token}, headers={"Cache-Control": "no-store"})
        elif request.path == "/api/token":
            self.spotify_token_response()
        elif request.path == "/api/me":
            self.spotify_profile()
        elif request.path == "/api/spotify/playlists":
            self.spotify_playlists()
        elif request.path == "/api/spotify/albums":
            self.spotify_saved_albums()
        elif request.path == "/api/spotify/album":
            self.spotify_album_tracks(query)
        elif request.path == "/api/spotify/saved-tracks":
            self.spotify_saved_tracks()
        elif request.path == "/api/spotify/playlist":
            self.spotify_playlist_tracks(query)
        elif request.path == "/api/search":
            self.spotify_search(query)
        elif request.path == "/api/lyrics" and "artist_name" in query:
            self.lrclib_lookup(query)
        elif request.path == "/api/genius":
            self.genius_search(query)
        elif request.path in STATIC_FILES:
            filename, content_type = STATIC_FILES[request.path]
            self.send_bytes((ROOT / filename).read_bytes(), content_type, include_body)
        elif request.path == "/api/tracks":
            self.send_bytes(json_bytes(self.get_tracks()), "application/json; charset=utf-8", include_body)
        elif request.path == "/api/artworks":
            artwork = sorted(
                (path.name for path in ROOT.iterdir() if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS),
                key=str.casefold,
            )
            self.send_bytes(json_bytes(artwork), "application/json; charset=utf-8", include_body)
        elif request.path == "/api/lyrics":
            lyrics = sorted(
                (path.name for path in ROOT.iterdir() if path.is_file() and path.suffix.lower() == ".lrc"),
                key=str.casefold,
            )
            self.send_json(lyrics, include_body=include_body)
        elif request.path == "/api/lyric":
            self.serve_lyric(parse_qs(request.query).get("file", [""])[0], include_body)
        elif request.path == "/api/cover":
            self.serve_embedded_cover(parse_qs(request.query).get("file", [""])[0], include_body)
        elif request.path.startswith("/artwork/"):
            self.serve_artwork(request.path[len("/artwork/"):], include_body)
        elif request.path.startswith("/media/"):
            self.serve_audio(request.path[len("/media/"):], include_body)
        else:
            self.send_error(404, "Not found")

    def send_json(
        self,
        value: object,
        status: int = 200,
        include_body: bool = True,
        headers: dict[str, str] | None = None,
    ) -> None:
        content = json_bytes(value)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        if self.path.startswith("/api/token"):
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if include_body:
            self.wfile.write(content)

    def redirect(self, location: str, cookie: str | None = None) -> None:
        self.send_response(302)
        self.send_header("Location", location)
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def spotify_login(self) -> None:
        if not spotify_configured():
            self.redirect("/?error=spotify_config")
            return
        oauth_state = secrets.token_urlsafe(32)
        OAUTH_STATES[oauth_state] = time.time() + 600
        for key, expires in list(OAUTH_STATES.items()):
            if expires < time.time():
                OAUTH_STATES.pop(key, None)
        parameters = urlencode({
            "response_type": "code",
            "client_id": os.environ["SPOTIFY_CLIENT_ID"],
            "scope": "streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative user-library-read",
            "redirect_uri": spotify_redirect_uri(),
            "state": oauth_state,
        })
        self.redirect(
            f"https://accounts.spotify.com/authorize?{parameters}",
            f"spotify_oauth_state={oauth_state}; HttpOnly; SameSite=Lax; Path=/; Max-Age=600",
        )

    def spotify_callback(self, query: dict[str, list[str]]) -> None:
        global SPOTIFY_TOKEN
        oauth_state = query.get("state", [""])[0]
        expected_expiry = OAUTH_STATES.pop(oauth_state, 0)
        cookie = SimpleCookie()
        cookie.load(self.headers.get("Cookie", ""))
        cookie_state = cookie.get("spotify_oauth_state")
        self.send_response(302)
        self.send_header("Set-Cookie", "spotify_oauth_state=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0")
        if query.get("error"):
            self.send_header("Location", f"/?{urlencode({'error': query['error'][0]})}")
        elif not oauth_state or not cookie_state or expected_expiry < time.time() or not secrets.compare_digest(oauth_state, cookie_state.value):
            self.send_header("Location", "/?error=oauth_state")
        else:
            try:
                SPOTIFY_TOKEN = exchange_spotify_token({
                    "grant_type": "authorization_code",
                    "code": query.get("code", [""])[0],
                    "redirect_uri": spotify_redirect_uri(),
                })
                self.send_header("Location", "/?connected=spotify")
            except (HTTPError, URLError, KeyError, ValueError, RuntimeError) as error:
                print(f"[music] Spotify authorization failed: {error}")
                self.send_header("Location", "/?error=spotify_token")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def spotify_token_response(self) -> None:
        try:
            self.send_json({"access_token": valid_spotify_token()})
        except PermissionError as error:
            self.send_json({"error": str(error)}, status=401)
        except (HTTPError, URLError, RuntimeError) as error:
            self.send_json({"error": f"Could not refresh Spotify token: {error}"}, status=502)

    def spotify_profile(self) -> None:
        try:
            profile = spotify_api_request("/me")
            self.send_json({"id": profile["id"], "display_name": profile.get("display_name")})
        except PermissionError as error:
            self.send_json({"error": str(error)}, status=401)
        except (HTTPError, URLError, RuntimeError, KeyError) as error:
            self.send_json({"error": str(error)}, status=502)

    def spotify_playlists(self) -> None:
        try:
            playlists = []
            offset = 0
            while offset < 1000:
                page = spotify_api_request(f"/me/playlists?{urlencode({'limit': 50, 'offset': offset})}")
                for playlist in page.get("items", []):
                    playlists.append({
                        "id": playlist["id"],
                        "name": playlist["name"],
                        "cover": (playlist.get("images") or [{}])[0].get("url", ""),
                        "url": playlist.get("external_urls", {}).get("spotify", ""),
                        "track_count": playlist.get("tracks", {}).get("total", 0),
                    })
                offset += len(page.get("items", []))
                if not page.get("next") or not page.get("items"):
                    break
            self.send_json({"playlists": playlists})
        except PermissionError as error:
            self.send_json({"error": str(error)}, status=401)
        except (HTTPError, URLError, RuntimeError, KeyError, TypeError) as error:
            self.send_json({"error": f"Could not import Spotify playlists: {error}"}, status=502)

    def spotify_saved_albums(self) -> None:
        try:
            albums = []
            offset = 0
            while offset < 100000:
                page = spotify_api_request(f"/me/albums?{urlencode({'limit': 50, 'offset': offset})}")
                items = page.get("items", [])
                for item in items:
                    album = item.get("album") or item
                    if not album.get("id"):
                        continue
                    albums.append({
                        "id": album["id"],
                        "name": album.get("name", "Unknown album"),
                        "cover": (album.get("images") or [{}])[0].get("url", ""),
                        "url": album.get("external_urls", {}).get("spotify", ""),
                        "track_count": album.get("total_tracks", 0),
                    })
                offset += len(items)
                if not page.get("next") or not items:
                    break
            self.send_json({"albums": albums})
        except PermissionError as error:
            status = 401 if "Connect Spotify" in str(error) or "expired" in str(error).lower() else 403
            self.send_json({"error": str(error)}, status=status)
        except (HTTPError, URLError, RuntimeError, KeyError, TypeError) as error:
            self.send_json({"error": f"Could not import Spotify saved albums: {error}"}, status=502)

    def spotify_album_tracks(self, query: dict[str, list[str]]) -> None:
        album_id = query.get("id", [""])[0]
        if not re.fullmatch(r"[A-Za-z0-9]{1,100}", album_id):
            self.send_json({"error": "Choose a valid Spotify album."}, status=400)
            return
        try:
            album = spotify_api_request(f"/albums/{album_id}")
            tracks = []
            offset = 0
            total = 0
            artwork = (album.get("images") or [{}])[0].get("url", "")
            while offset < 100000:
                page = spotify_api_request(
                    f"/albums/{album_id}/tracks?{urlencode({'limit': 50, 'offset': offset})}"
                )
                items = page.get("items", [])
                total = page.get("total", total)
                for track in items:
                    if not track.get("id"):
                        continue
                    tracks.append({
                        "name": f"spotify:{track['id']}",
                        "title": track.get("name", "Unknown track"),
                        "artist": ", ".join(artist["name"] for artist in track.get("artists", [])),
                        "album": album.get("name", ""),
                        "duration": track.get("duration_ms", 0) / 1000,
                        "artwork": artwork,
                        "provider": "spotify",
                        "url": track.get("external_urls", {}).get("spotify", ""),
                    })
                offset += len(items)
                if not page.get("next") or not items:
                    break
            self.send_json({"tracks": tracks, "truncated": total > len(tracks)})
        except PermissionError as error:
            status = 401 if "Connect Spotify" in str(error) else 403
            self.send_json({"error": str(error)}, status=status)
        except (HTTPError, URLError, RuntimeError, KeyError, TypeError) as error:
            self.send_json({"error": f"Could not import this Spotify album: {error}"}, status=502)

    def spotify_playlist_tracks(self, query: dict[str, list[str]]) -> None:
        playlist_id = query.get("id", [""])[0]
        if not re.fullmatch(r"[A-Za-z0-9]{1,100}", playlist_id):
            self.send_json({"error": "Choose a valid Spotify playlist."}, status=400)
            return
        try:
            tracks = []
            offset = 0
            total = 0
            while offset < 100000:
                page = spotify_api_request(
                    f"/playlists/{playlist_id}/items?{urlencode({'limit': 100, 'offset': offset})}"
                )
                total = page.get("total", total)
                for item in page.get("items", []):
                    track = item.get("item") or item.get("track")
                    if not track or not track.get("id"):
                        continue
                    tracks.append({
                        "name": f"spotify:{track['id']}",
                        "title": track.get("name", "Unknown track"),
                        "artist": ", ".join(artist["name"] for artist in track.get("artists", [])),
                        "album": track.get("album", {}).get("name", ""),
                        "duration": track.get("duration_ms", 0) / 1000,
                        "artwork": ((track.get("album") or {}).get("images") or [{}])[0].get("url", ""),
                        "provider": "spotify",
                        "url": track.get("external_urls", {}).get("spotify", ""),
                    })
                offset += len(page.get("items", []))
                if not page.get("next") or not page.get("items"):
                    break
            self.send_json({"tracks": tracks, "truncated": total > len(tracks)})
        except PermissionError as error:
            status = 401 if "Connect Spotify" in str(error) else 403
            self.send_json({"error": str(error)}, status=status)
        except (HTTPError, URLError, RuntimeError, KeyError, TypeError) as error:
            self.send_json({"error": f"Could not import this Spotify playlist: {error}"}, status=502)

    def spotify_saved_tracks(self) -> None:
        try:
            tracks = []
            offset = 0
            while offset < 100000:
                page = spotify_api_request(f"/me/tracks?{urlencode({'limit': 50, 'offset': offset})}")
                for item in page.get("items", []):
                    track = item.get("track")
                    if not track or not track.get("id"):
                        continue
                    tracks.append({
                        "name": f"spotify:{track['id']}",
                        "title": track.get("name", "Unknown track"),
                        "artist": ", ".join(artist["name"] for artist in track.get("artists", [])),
                        "album": track.get("album", {}).get("name", ""),
                        "duration": track.get("duration_ms", 0) / 1000,
                        "artwork": ((track.get("album") or {}).get("images") or [{}])[0].get("url", ""),
                        "provider": "spotify",
                        "url": track.get("external_urls", {}).get("spotify", ""),
                    })
                offset += len(page.get("items", []))
                if not page.get("next") or not page.get("items"):
                    break
            self.send_json({"tracks": tracks})
        except PermissionError as error:
            if "Connect Spotify" in str(error):
                self.send_json({"error": str(error)}, status=401)
            else:
                self.send_json({"error": "Spotify library access is required. Reconnect Spotify and approve the Liked Songs permission."}, status=403)
        except HTTPError as error:
            if error.code == 403:
                self.send_json({"error": "Spotify library access is required. Reconnect Spotify and approve the Liked Songs permission."}, status=403)
            else:
                self.send_json({"error": f"Could not load Spotify Liked Songs: HTTP {error.code}."}, status=502)
        except (URLError, RuntimeError, KeyError, TypeError) as error:
            self.send_json({"error": f"Could not load Spotify Liked Songs: {error}"}, status=502)

    def spotify_search(self, query: dict[str, list[str]]) -> None:
        term = query.get("q", [""])[0].strip()
        if not term or len(term) > 160:
            self.send_json({"error": "Enter a search term up to 160 characters."}, status=400)
            return
        try:
            result = spotify_api_request(f"/search?{urlencode({'q': term, 'type': 'track', 'limit': 20})}")
            tracks = [{
                "id": track["id"],
                "uri": track["uri"],
                "title": track["name"],
                "artists": [artist["name"] for artist in track["artists"]],
                "album": track["album"]["name"],
                "artwork": track["album"]["images"][0]["url"] if track["album"]["images"] else "",
                "duration_ms": track["duration_ms"],
            } for track in result.get("tracks", {}).get("items", [])]
            self.send_json({"tracks": tracks})
        except PermissionError as error:
            self.send_json({"error": str(error)}, status=401)
        except (HTTPError, URLError, RuntimeError, KeyError) as error:
            self.send_json({"error": f"Spotify search failed: {error}"}, status=502)

    def spotify_play(self) -> None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 8192:
                self.send_json({"error": "Choose a valid Spotify track."}, status=400)
                return
            payload = json.loads(self.rfile.read(length))
            device_id = parse_qs(urlsplit(self.path).query).get("device_id", [""])[0]
            uris = payload.get("uris")
            position_ms = payload.get("position_ms", 0)
            if (not device_id or len(device_id) > 256 or not isinstance(uris, list) or len(uris) != 1
                    or not isinstance(uris[0], str) or not uris[0].startswith("spotify:track:")
                    or not isinstance(position_ms, int) or position_ms < 0 or position_ms > 86_400_000):
                self.send_json({"error": "Choose a valid Spotify track and connect the player."}, status=400)
                return
            spotify_api_request(
                f"/me/player/play?{urlencode({'device_id': device_id})}",
                method="PUT",
                body={"uris": uris, "position_ms": position_ms},
            )
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
        except PermissionError as error:
            self.send_json({"error": str(error)}, status=401)
        except (HTTPError, URLError, RuntimeError, ValueError, TypeError) as error:
            status = 403 if "Premium" in str(error) else 502
            self.send_json({"error": str(error)}, status=status)

    def lrclib_lookup(self, query: dict[str, list[str]]) -> None:
        artist = query.get("artist_name", [""])[0].strip()
        title = query.get("track_name", [""])[0].strip()
        try:
            duration = float(query.get("duration", ["0"])[0])
        except ValueError:
            duration = 0.0
        if not title or len(title) > 220 or len(artist) > 220:
            self.send_json({"error": "Choose a song with a valid title before looking up lyrics."}, status=400)
            return
        if not (duration > 0 and duration < 86400):
            duration = 0.0

        def request_lyrics(endpoint: str, parameters: dict[str, object]) -> object:
            request = Request(
                f"https://lrclib.net/api/{endpoint}?{urlencode(parameters)}",
                headers={"User-Agent": "theleakpage/1.0 (local music player)"},
            )
            try:
                with open_https(request, timeout=15) as response:
                    return json.loads(response.read())
            except HTTPError as error:
                if error.code == 404:
                    return None
                raise

        try:
            lyrics = None
            if artist and duration:
                lyrics = request_lyrics("get", {
                    "artist_name": artist,
                    "track_name": title,
                    "duration": round(duration),
                })
            if not lyrics or not lyrics.get("syncedLyrics"):
                parameters = {"track_name": title}
                if artist:
                    parameters["artist_name"] = artist
                results = request_lyrics("search", parameters) or []
                if not isinstance(results, list):
                    raise ValueError("LRCLIB returned an unexpected search response.")
                normalized_title = re.sub(r"[^a-z0-9]", "", title.casefold())
                normalized_artist = re.sub(r"[^a-z0-9]", "", artist.casefold())
                matches = [
                    item for item in results
                    if re.sub(r"[^a-z0-9]", "", str(item.get("trackName", "")).casefold()) == normalized_title
                ]
                artist_matches = [
                    item for item in matches
                    if normalized_artist and normalized_artist in re.sub(r"[^a-z0-9]", "", str(item.get("artistName", "")).casefold())
                ]
                if artist_matches:
                    matches = artist_matches

                def match_rank(item: dict[str, object]) -> tuple[int, float]:
                    try:
                        difference = abs(float(item.get("duration", 0)) - duration) if duration else 0
                    except (TypeError, ValueError):
                        difference = float("inf")
                    return (int(bool(item.get("syncedLyrics"))), -difference)

                matches.sort(key=match_rank, reverse=True)
                selected = matches[0] if matches else None
                if selected and duration:
                    try:
                        selected_duration = float(selected.get("duration", duration))
                    except (TypeError, ValueError):
                        selected_duration = duration
                    if abs(selected_duration - duration) > max(8, duration * 0.06):
                        selected = None
                if selected and (not lyrics or not lyrics.get("syncedLyrics")):
                    lyrics = selected
            if not isinstance(lyrics, dict):
                lyrics = {}
            self.send_json({
                "syncedLyrics": lyrics.get("syncedLyrics") if lyrics else None,
                "plainLyrics": lyrics.get("plainLyrics") if lyrics else None,
                "source": "LRCLIB",
                "notFound": not bool(lyrics),
            })
        except HTTPError as error:
            if error.code == 404:
                self.send_json({"syncedLyrics": None, "plainLyrics": None, "notFound": True})
            else:
                status = error.code if error.code in (429, 503) else 502
                retry_after = error.headers.get("Retry-After", "")
                headers = {"Retry-After": retry_after} if retry_after.isdigit() else None
                self.send_json({"error": f"LRCLIB returned HTTP {error.code}."}, status=status, headers=headers)
        except (URLError, ValueError) as error:
            self.send_json({"error": f"Could not load LRCLIB lyrics: {error}"}, status=502)

    def genius_search(self, query: dict[str, list[str]]) -> None:
        term = query.get("q", [""])[0].strip()
        token = os.environ.get("GENIUS_ACCESS_TOKEN", "")
        if not term or len(term) > 220:
            self.send_json({"error": "Choose a song before searching Genius."}, status=400)
            return
        if not token or token.startswith("your_"):
            self.send_json({"configured": False, "song": None})
            return
        request = Request(
            f"https://api.genius.com/search?{urlencode({'q': term})}",
            headers={"Authorization": f"Bearer {token}"},
        )
        try:
            with open_https(request, timeout=15) as response:
                result = json.loads(response.read())
            hits = result.get("response", {}).get("hits", [])
            song = hits[0]["result"] if hits else None
            self.send_json({
                "configured": True,
                "song": {
                    "title": song.get("title"),
                    "artist": song.get("primary_artist", {}).get("name", ""),
                    "url": song.get("url"),
                } if song else None,
            })
        except (HTTPError, URLError, ValueError, KeyError) as error:
            self.send_json({"error": f"Could not search Genius: {error}"}, status=502)

    def get_tracks(self) -> list[dict[str, object]]:
        tracks = []
        uploads = read_uploads()
        for path in ROOT.iterdir():
            if path.is_file() and path.suffix.lower() in AUDIO_EXTENSIONS:
                tags = self.read_id3_tags(path) if path.suffix.lower() == ".mp3" else {}
                track = {
                    "name": path.name,
                    "title": tags.get("title") or path.stem,
                    "artist": tags.get("artist", ""),
                    "album": tags.get("album", ""),
                    "hasCover": bool(tags.get("hasCover")),
                    "size": path.stat().st_size,
                }
                if path.name in uploads:
                    metadata = uploads[path.name]
                    track.update({
                        "title": tags.get("title") or metadata.get("title") or path.stem,
                        "isUserUpload": True,
                        "visibility": "public",
                    })
                tracks.append(track)
        return sorted(tracks, key=lambda track: str(track["title"]).casefold())

    def generate_original_lyrics(self) -> None:
        api_key = os.environ.get("OPENAI_API_KEY", "")
        if not api_key or api_key.startswith("your_"):
            self.send_json({"error": "Add OPENAI_API_KEY to the server .env to enable original lyrics generation."}, status=503)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 16384:
                self.send_json({"error": "Choose a valid lyrics prompt."}, status=400)
                return
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError("Invalid JSON request.")
            title = str(payload.get("title", "")).strip()[:120]
            artist = str(payload.get("artist", "")).strip()[:120]
            prompt = str(payload.get("prompt", "")).strip()[:1200]
            if not title:
                self.send_json({"error": "Choose a song before generating original lyrics."}, status=400)
                return
            system = (
                "You write completely original, new song lyrics. Do not reproduce, continue, "
                "quote, or closely imitate copyrighted songs or living artists' styles. "
                "Return only plain text with blank lines between sections and no timestamps, "
                "labels, intro, outro, or explanation."
            )
            user = (
                f"Song title context: {title}\n"
                f"Artist credit context: {artist or 'Unknown artist'}\n"
                f"Creative direction: {prompt or 'Write an emotional, memorable original song'}\n"
                "Create 24 to 40 lines with a verse/chorus structure."
            )
            request = Request(
                "https://api.openai.com/v1/chat/completions",
                data=json.dumps({
                    "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                    "temperature": 0.85,
                    "max_tokens": 1200,
                }).encode(),
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with open_https(request, timeout=45) as response:
                result = json.loads(response.read())
            content = result.get("choices", [{}])[0].get("message", {}).get("content", "")
            if not isinstance(content, str) or not content.strip():
                raise RuntimeError("The lyrics model returned no text.")
            lines = [
                line.strip()
                for line in content.splitlines()
                if line.strip()
            ]
            self.send_json({"lyrics": "\n".join(lines), "source": "original-ai"})
        except HTTPError as error:
            detail = error.read().decode("utf-8", "replace")
            self.send_json({"error": f"The ChatGPT API returned HTTP {error.code}.", "detail": detail[:500]}, status=502)
        except (json.JSONDecodeError, KeyError, ValueError, RuntimeError, URLError) as error:
            self.send_json({"error": f"Could not generate original lyrics: {error}"}, status=502)

    def upload_public_track(self) -> None:
        length = self.headers.get("Content-Length")
        if not length or not length.isdigit():
            self.send_error(411, "Content-Length is required")
            return
        size = int(length)
        if size <= 0 or size > MAX_UPLOAD_BYTES:
            self.send_error(413, "Choose an audio file up to 100 MB")
            return
        original_name = parse_qs(urlsplit(self.path).query).get("filename", [""])[0]
        extension = Path(original_name).suffix.lower()
        if Path(original_name).name != original_name or extension not in AUDIO_EXTENSIONS:
            self.send_error(400, "Choose an MP3, WAV, M4A, FLAC, or OGG audio file")
            return
        if self.headers.get("Content-Type", "").split(";", 1)[0] != "application/octet-stream":
            self.send_error(415, "Audio uploads must use application/octet-stream")
            return
        filename = f"theleakpage-{uuid.uuid4().hex}{extension}"
        destination = ROOT / filename
        try:
            content = self.rfile.read(size)
            if len(content) != size:
                self.send_error(400, "Audio upload was incomplete")
                return
            with destination.open("xb") as audio:
                audio.write(content)
            uploads = read_uploads()
            uploads[filename] = {
                "title": Path(original_name).stem,
                "visibility": "public",
            }
            write_uploads(uploads)
        except (OSError, ValueError) as error:
            destination.unlink(missing_ok=True)
            print(f"[music] Upload failed: {error}")
            self.send_error(500, "Could not save this audio file")
            return
        track = next((item for item in self.get_tracks() if item["name"] == filename), None)
        if track is None:
            self.send_error(500, "Audio was saved but could not be added to the library")
            return
        body = json_bytes(track)
        self.send_response(201)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    @staticmethod
    def syncsafe_integer(value: bytes) -> int:
        if len(value) != 4:
            return 0
        return (value[0] << 21) | (value[1] << 14) | (value[2] << 7) | value[3]

    @staticmethod
    def decode_id3_text(value: bytes) -> str:
        if not value:
            return ""
        codecs = {0: "latin-1", 1: "utf-16", 2: "utf-16-be", 3: "utf-8"}
        return value[1:].decode(codecs.get(value[0], "latin-1"), errors="replace").strip("\x00\ufeff ")

    @staticmethod
    def split_id3_description(value: bytes, encoding: int) -> bytes:
        terminator = b"\x00\x00" if encoding in (1, 2) else b"\x00"
        index = value.find(terminator)
        if index < 0:
            return b""
        end = index + len(terminator)
        if encoding in (1, 2) and end % 2:
            end += 1
        return value[end:]

    @classmethod
    def read_id3_tags(cls, path: Path, include_cover: bool = False) -> dict[str, object]:
        tags: dict[str, object] = {}
        try:
            with path.open("rb") as audio:
                header = audio.read(10)
                if len(header) != 10 or header[:3] != b"ID3":
                    return tags
                version = header[3]
                if version not in (2, 3, 4):
                    return tags
                tag_size = min(cls.syncsafe_integer(header[6:10]), 32 * 1024 * 1024)
                data = audio.read(tag_size)
        except OSError:
            return tags

        position = 0
        if header[5] & 0x40:
            if version == 2 or len(data) < 4:
                return tags
            extended_size = (
                int.from_bytes(data[:4], "big") + 4
                if version == 3
                else cls.syncsafe_integer(data[:4])
            )
            if extended_size < 4 or extended_size > len(data):
                return tags
            position = extended_size

        while position < len(data):
            if version == 2:
                if position + 6 > len(data):
                    break
                frame_id = data[position:position + 3].decode("ascii", errors="ignore")
                frame_size = int.from_bytes(data[position + 3:position + 6], "big")
                header_size = 6
            else:
                if position + 10 > len(data):
                    break
                frame_id = data[position:position + 4].decode("ascii", errors="ignore")
                size_bytes = data[position + 4:position + 8]
                frame_size = cls.syncsafe_integer(size_bytes) if version == 4 else int.from_bytes(size_bytes, "big")
                header_size = 10
            if not frame_id.strip("\x00") or frame_size <= 0:
                break
            body_start = position + header_size
            body_end = body_start + frame_size
            if body_end > len(data):
                break
            body = data[body_start:body_end]
            position = body_end
            if frame_id in ("TIT2", "TT2"):
                tags["title"] = cls.decode_id3_text(body)
            elif frame_id in ("TPE1", "TP1"):
                tags["artist"] = cls.decode_id3_text(body)
            elif frame_id in ("TALB", "TAL"):
                tags["album"] = cls.decode_id3_text(body)
            elif frame_id == "APIC" and len(body) > 4:
                mime_end = body.find(b"\x00", 1)
                if mime_end < 0 or mime_end + 2 >= len(body):
                    continue
                tags["hasCover"] = True
                if include_cover:
                    mime = body[1:mime_end].decode("ascii", errors="ignore") or "image/jpeg"
                    image = cls.split_id3_description(body[mime_end + 2:], body[0])
                    if image:
                        tags["cover"] = (mime, image)
            elif frame_id == "PIC" and len(body) > 5:
                tags["hasCover"] = True
                if not include_cover:
                    continue
                image_format = body[1:4].decode("ascii", errors="ignore").lower()
                mime = "image/png" if image_format == "png" else "image/jpeg"
                image = cls.split_id3_description(body[5:], body[0])
                if image:
                    tags["cover"] = (mime, image)
        return tags

    def serve_embedded_cover(self, filename: str, include_body: bool) -> None:
        path = self.safe_root_file(filename, AUDIO_EXTENSIONS)
        if path is None:
            self.send_error(404, "Audio file not found")
            return
        tags = self.read_id3_tags(path, include_cover=True) if path.suffix.lower() == ".mp3" else {}
        cover = tags.get("cover")
        if not cover:
            self.send_error(404, "No embedded cover art")
            return
        content_type, content = cover
        self.send_bytes(content, str(content_type), include_body)

    def serve_artwork(self, encoded_filename: str, include_body: bool) -> None:
        path = self.safe_root_file(unquote(encoded_filename), IMAGE_EXTENSIONS)
        if path is None:
            self.send_error(404, "Artwork not found")
            return
        try:
            content = path.read_bytes()
        except OSError:
            self.send_error(500, "Could not read artwork")
            return
        self.send_bytes(content, mimetypes.guess_type(path.name)[0] or "application/octet-stream", include_body)

    def serve_lyric(self, filename: str, include_body: bool) -> None:
        path = self.safe_root_file(filename, {".lrc"})
        if path is None:
            self.send_error(404, "Lyrics file not found")
            return
        try:
            content = path.read_text(encoding="utf-8-sig", errors="replace")
        except OSError:
            self.send_error(500, "Could not read lyrics file")
            return
        self.send_bytes(json_bytes({"name": path.name, "text": content}), "application/json; charset=utf-8", include_body)

    def serve_audio(self, encoded_filename: str, include_body: bool) -> None:
        filename = unquote(encoded_filename)
        path = self.safe_root_file(filename, AUDIO_EXTENSIONS)
        if path is None:
            self.send_error(404, "Audio file not found")
            return
        try:
            size = path.stat().st_size
            start, end, partial = self.get_range(size)
            if start is None:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            length = end - start + 1
            self.send_response(206 if partial else 200)
            self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "application/octet-stream")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(length))
            self.send_header("Cache-Control", "private, max-age=3600")
            if partial:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            if include_body:
                with path.open("rb") as audio:
                    audio.seek(start)
                    remaining = length
                    while remaining:
                        chunk = audio.read(min(64 * 1024, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
        except (OSError, BrokenPipeError):
            return

    def get_range(self, size: int) -> tuple[int | None, int, bool]:
        value = self.headers.get("Range")
        if not value:
            return 0, max(size - 1, 0), False
        match = RANGE_PATTERN.fullmatch(value.strip())
        if not match or size == 0:
            return None, 0, True
        first, last = match.groups()
        if first:
            start = int(first)
            end = min(int(last), size - 1) if last else size - 1
        elif last:
            suffix_length = int(last)
            start = max(size - suffix_length, 0)
            end = size - 1
        else:
            return None, 0, True
        if start >= size or end < start:
            return None, 0, True
        return start, end, True

    @staticmethod
    def safe_root_file(filename: str, extensions: set[str]) -> Path | None:
        if not filename or Path(filename).name != filename:
            return None
        candidate = (ROOT / filename).resolve()
        if candidate.parent != ROOT or candidate.suffix.lower() not in extensions or not candidate.is_file():
            return None
        return candidate

    def send_bytes(self, content: bytes, content_type: str, include_body: bool) -> None:
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if include_body:
            self.wfile.write(content)

    def log_message(self, format_string: str, *args: object) -> None:
        print(f"[music] {self.address_string()} - {format_string % args}")


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "127.0.0.1")
    server = ThreadingHTTPServer((host, port), MusicHandler)
    display_host = "127.0.0.1" if host in {"0.0.0.0", "::"} else host
    print(f"Music library ready at http://{display_host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down music library.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
