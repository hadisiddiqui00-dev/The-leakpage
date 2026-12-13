import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import fetch from "node-fetch";

dotenv.config();

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);
const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".flac", ".ogg"]);
const UPLOADS_FILE = path.join(ROOT, ".theleakpage-uploads.json");
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const AUDIO_CONTENT_TYPES = new Map([
  [".mp3", "audio/mpeg"],
  [".wav", "audio/wav"],
  [".m4a", "audio/mp4"],
  [".flac", "audio/flac"],
  [".ogg", "audio/ogg"],
]);
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const app = express();
const SPOTIFY_SESSION_COOKIE = "spotify_session";
const SPOTIFY_OAUTH_COOKIE = "spotify_oauth_state";

const spotifyConfigured = () => Boolean(
  process.env.SPOTIFY_CLIENT_ID
  && process.env.SPOTIFY_CLIENT_SECRET
  && !process.env.SPOTIFY_CLIENT_ID.startsWith("your_")
  && !process.env.SPOTIFY_CLIENT_SECRET.startsWith("your_"),
);
const geniusConfigured = () => Boolean(
  process.env.GENIUS_ACCESS_TOKEN && !process.env.GENIUS_ACCESS_TOKEN.startsWith("your_"),
);
const redirectUri = () => process.env.SPOTIFY_REDIRECT_URI || `http://127.0.0.1:${PORT}/callback`;

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cors({ origin: [`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`] }));
app.use(express.json({ limit: "32kb" }));

function sendError(response, status, message) {
  response.status(status).json({ error: message });
}

function safeRootFile(filename, extensions) {
  if (!filename || path.basename(filename) !== filename) return null;
  const candidate = path.resolve(ROOT, filename);
  if (path.dirname(candidate) !== ROOT || !extensions.has(path.extname(candidate).toLowerCase())) return null;
  try {
    return fs.statSync(candidate).isFile() ? candidate : null;
  } catch {
    return null;
  }
}

function syncsafeInteger(value) {
  if (value.length !== 4) return 0;
  return (value[0] << 21) | (value[1] << 14) | (value[2] << 7) | value[3];
}

function decodeId3Text(value) {
  if (!value.length) return "";
  const encoding = value[0];
  const content = value.subarray(1);
  try {
    const decoded = encoding === 1 ? content.toString("utf16le")
      : encoding === 2 ? content.toString("utf16le")
        : encoding === 3 ? content.toString("utf8") : content.toString("latin1");
    return decoded.replace(/^\uFEFF/, "").replace(/\0+$/g, "").trim();
  } catch {
    return "";
  }
}

function id3DescriptionEnd(value, encoding) {
  if (encoding === 1 || encoding === 2) {
    for (let index = 0; index + 1 < value.length; index += 1) {
      if (value[index] === 0 && value[index + 1] === 0) return index + (index % 2 ? 2 : 2);
    }
  } else {
    const index = value.indexOf(0);
    if (index >= 0) return index + 1;
  }
  return -1;
}

function readId3Tags(filename, includeCover = false) {
  const tags = {};
  let handle;
  try {
    handle = fs.openSync(filename, "r");
    const header = Buffer.alloc(10);
    if (fs.readSync(handle, header, 0, 10, 0) !== 10 || header.toString("ascii", 0, 3) !== "ID3") return tags;
    const version = header[3];
    if (![2, 3, 4].includes(version)) return tags;
    const tagSize = Math.min(syncsafeInteger(header.subarray(6, 10)), 32 * 1024 * 1024);
    const data = Buffer.alloc(tagSize);
    fs.readSync(handle, data, 0, tagSize, 10);
    let position = 0;
    if (header[5] & 0x40) {
      if (version === 2 || data.length < 4) return tags;
      const extendedSize = version === 3
        ? data.readUInt32BE(0) + 4
        : syncsafeInteger(data.subarray(0, 4));
      if (extendedSize < 4 || extendedSize > data.length) return tags;
      position = extendedSize;
    }
    while (position < data.length) {
      const oldHeader = version === 2;
      const headerSize = oldHeader ? 6 : 10;
      if (position + headerSize > data.length) break;
      const frameId = data.toString("ascii", position, position + (oldHeader ? 3 : 4));
      const sizeOffset = position + (oldHeader ? 3 : 4);
      const frameSize = oldHeader ? data.readUIntBE(sizeOffset, 3)
        : version === 4 ? syncsafeInteger(data.subarray(sizeOffset, sizeOffset + 4))
          : data.readUInt32BE(sizeOffset);
      if (!frameId.replace(/\0/g, "") || frameSize <= 0) break;
      const start = position + headerSize;
      const end = start + frameSize;
      if (end > data.length) break;
      const frame = data.subarray(start, end);
      position = end;
      if (["TIT2", "TT2"].includes(frameId)) tags.title = decodeId3Text(frame);
      if (["TPE1", "TP1"].includes(frameId)) tags.artist = decodeId3Text(frame);
      if (["TALB", "TAL"].includes(frameId)) tags.album = decodeId3Text(frame);
      if (["APIC", "PIC"].includes(frameId) && frame.length > 5) {
        tags.hasCover = true;
        if (!includeCover) continue;
        const encoding = frame[0];
        let mime = "image/jpeg";
        let descriptionStart;
        if (frameId === "PIC") {
          const format = frame.toString("ascii", 1, 4).toLowerCase();
          mime = format === "png" ? "image/png" : "image/jpeg";
          descriptionStart = 5;
        } else {
          const mimeEnd = frame.indexOf(0, 1);
          if (mimeEnd < 0 || mimeEnd + 2 >= frame.length) continue;
          mime = frame.toString("ascii", 1, mimeEnd) || mime;
          descriptionStart = mimeEnd + 2;
        }
        const descriptionEnd = id3DescriptionEnd(frame.subarray(descriptionStart), encoding);
        if (descriptionEnd >= 0) {
          const image = frame.subarray(descriptionStart + descriptionEnd);
          if (image.length) {
            tags.coverType = mime;
            tags.cover = image;
          }
        }
      }
    }
    return tags;
  } catch (error) {
    console.error(`Could not read audio tags from ${path.basename(filename)}:`, error.message);
    return tags;
  } finally {
    if (handle !== undefined) fs.closeSync(handle);
  }
}

function scanTracks() {
  const tracks = [];
  const uploads = readUploadMetadata();
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (!entry.isFile() || !AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const filename = path.join(ROOT, entry.name);
    const tags = path.extname(entry.name).toLowerCase() === ".mp3" ? readId3Tags(filename) : {};
    tracks.push({
      name: entry.name,
      title: tags.title || uploads[entry.name]?.title || path.parse(entry.name).name,
      artist: tags.artist || "",
      album: tags.album || "",
      hasCover: Boolean(tags.hasCover),
      size: fs.statSync(filename).size,
      ...(uploads[entry.name] ? { isUserUpload: true, visibility: "public" } : {}),
    });
  }
  return tracks.sort((first, second) => first.title.localeCompare(second.title, undefined, { sensitivity: "base" }));
}

function readUploadMetadata() {
  try {
    const metadata = JSON.parse(fs.readFileSync(UPLOADS_FILE, "utf8"));
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) throw new Error("Upload metadata must be an object.");
    return metadata;
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function writeUploadMetadata(metadata) {
  const temporary = `${UPLOADS_FILE}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(metadata, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temporary, UPLOADS_FILE);
}

function rangeResponse(request, response, filename) {
  const size = fs.statSync(filename).size;
  const header = request.headers.range;
  let start = 0;
  let end = Math.max(size - 1, 0);
  let status = 200;
  if (header) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
    if (!match || size === 0 || (!match[1] && !match[2])) {
      response.set("Content-Range", `bytes */${size}`).status(416).end();
      return;
    }
    if (match[1]) {
      start = Number(match[1]);
      end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    } else {
      start = Math.max(size - Number(match[2]), 0);
    }
    if (start >= size || end < start) {
      response.set("Content-Range", `bytes */${size}`).status(416).end();
      return;
    }
    status = 206;
  }
  response.status(status)
    .set("Content-Type", AUDIO_CONTENT_TYPES.get(path.extname(filename).toLowerCase()) || "application/octet-stream")
    .set("Accept-Ranges", "bytes")
    .set("Content-Length", String(end - start + 1))
    .set("Cache-Control", "private, max-age=3600");
  if (status === 206) response.set("Content-Range", `bytes ${start}-${end}/${size}`);
  fs.createReadStream(filename, { start, end }).on("error", (error) => {
    console.error("Audio stream failed:", error.message);
    if (!response.headersSent) response.sendStatus(500);
    else response.destroy(error);
  }).pipe(response);
}

function cookieValue(request, name) {
  const prefix = `${name}=`;
  for (const cookie of (request.headers.cookie || "").split(";")) {
    const item = cookie.trim();
    if (item.startsWith(prefix)) {
      try {
        return decodeURIComponent(item.slice(prefix.length));
      } catch {
        return "";
      }
    }
  }
  return "";
}

function cookieOptions(request, maxAge) {
  return `HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${request.secure ? "; Secure" : ""}`;
}

function spotifySessionKey() {
  const secret = process.env.SPOTIFY_SESSION_SECRET || process.env.SPOTIFY_CLIENT_SECRET || "";
  if (!secret) throw new Error("Spotify session encryption is not configured.");
  return crypto.createHash("sha256").update(secret).digest();
}

function sealSpotifySession(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", spotifySessionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(token)), cipher.final()]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

function readSpotifySession(request) {
  const value = cookieValue(request, SPOTIFY_SESSION_COOKIE);
  if (!value) return null;
  try {
    const [iv, authTag, ciphertext] = value.split(".");
    if (!iv || !authTag || !ciphertext) throw new Error("Malformed Spotify session cookie.");
    const decipher = crypto.createDecipheriv("aes-256-gcm", spotifySessionKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(authTag, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const token = JSON.parse(plaintext);
    if (typeof token.accessToken !== "string" || !Number.isFinite(token.expiresAt)) {
      throw new Error("Invalid Spotify session data.");
    }
    return token;
  } catch (error) {
    console.warn("Ignoring an invalid Spotify session cookie:", error.message);
    return null;
  }
}

function setSpotifySession(response, request, token) {
  response.append(
    "Set-Cookie",
    `${SPOTIFY_SESSION_COOKIE}=${sealSpotifySession(token)}; ${cookieOptions(request, 30 * 24 * 60 * 60)}`,
  );
  response.set("Cache-Control", "no-store");
}

function clearCookie(response, request, name) {
  response.append("Set-Cookie", `${name}=; ${cookieOptions(request, 0)}`);
}

async function exchangeSpotifyToken(parameters, previousRefreshToken = "") {
  if (!spotifyConfigured()) throw new Error("Add Spotify Client ID and Secret to .env, then restart Afterhours.");
  const credentials = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString("base64");
  const result = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(parameters),
  });
  const data = await result.json();
  if (!result.ok) {
    console.error("Spotify OAuth error:", data.error_description || data.error || result.status);
    throw new Error("Spotify sign-in failed. Check the app credentials and redirect URI.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || previousRefreshToken,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
}

async function validSpotifyToken(request, response) {
  let token = readSpotifySession(request);
  if (!token) return null;
  if (token.expiresAt <= Date.now() + 60_000) {
    if (!token.refreshToken) {
      clearCookie(response, request, SPOTIFY_SESSION_COOKIE);
      return null;
    }
    try {
      token = await exchangeSpotifyToken(
        { grant_type: "refresh_token", refresh_token: token.refreshToken },
        token.refreshToken,
      );
      setSpotifySession(response, request, token);
    } catch (error) {
      clearCookie(response, request, SPOTIFY_SESSION_COOKIE);
      throw error;
    }
  }
  return token.accessToken;
}

async function spotifyRequest(endpoint, options, request, response) {
  const token = await validSpotifyToken(request, response);
  if (!token) {
    const error = new Error("Connect Spotify to use Spotify search and playback.");
    error.status = 401;
    throw error;
  }
  const result = await fetch(`https://api.spotify.com/v1${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  if (result.status === 204) return null;
  const data = await result.json().catch(() => ({}));
  if (!result.ok) {
    const error = new Error(data.error?.message || `Spotify returned HTTP ${result.status}.`);
    error.status = result.status;
    throw error;
  }
  return data;
}

app.get("/api/tracks", (request, response) => response.json(scanTracks()));

app.post("/api/uploads", express.raw({ type: "application/octet-stream", limit: MAX_UPLOAD_BYTES }), (request, response) => {
  if (process.env.NETLIFY === "true") {
    return sendError(response, 501, "Public audio uploads are unavailable on the Netlify deployment.");
  }
  const originalName = String(request.query.filename || "");
  const extension = path.extname(originalName).toLowerCase();
  if (!originalName || path.basename(originalName) !== originalName || !AUDIO_EXTENSIONS.has(extension)) {
    return sendError(response, 400, "Choose an MP3, WAV, M4A, FLAC, or OGG audio file.");
  }
  if (!Buffer.isBuffer(request.body) || request.body.length === 0 || request.body.length > MAX_UPLOAD_BYTES) {
    return sendError(response, 400, "Choose an audio file larger than 0 bytes and up to 100 MB.");
  }
  const filename = `theleakpage-${crypto.randomUUID()}${extension}`;
  try {
    fs.writeFileSync(path.join(ROOT, filename), request.body, { flag: "wx", mode: 0o600 });
    const uploads = readUploadMetadata();
    uploads[filename] = { title: path.parse(originalName).name, visibility: "public" };
    writeUploadMetadata(uploads);
    const track = scanTracks().find((item) => item.name === filename);
    if (!track) throw new Error("Uploaded audio could not be added to the library.");
    return response.status(201).json(track);
  } catch (error) {
    try { fs.unlinkSync(path.join(ROOT, filename)); } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT") console.error("Could not clean up failed upload:", cleanupError.message);
    }
    console.error("Public music upload failed:", error.message);
    return sendError(response, 500, "Could not save this audio file.");
  }
});

app.get("/api/artworks", (request, response) => {
  const artwork = fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((first, second) => first.localeCompare(second));
  response.json(artwork);
});

app.get("/api/lyrics/files", (request, response) => {
  response.json(fs.readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isFile() && path.extname(entry.name).toLowerCase() === ".lrc")
    .map((entry) => entry.name)
    .sort((first, second) => first.localeCompare(second)));
});

app.get("/api/local-lyric", (request, response) => {
  const filename = safeRootFile(String(request.query.file || ""), new Set([".lrc"]));
  if (!filename) return sendError(response, 404, "Lyrics file not found.");
  try {
    return response.json({ name: path.basename(filename), text: fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, "") });
  } catch (error) {
    console.error("Could not read LRC file:", error.message);
    return sendError(response, 500, "Could not read lyrics file.");
  }
});

app.get("/api/cover", (request, response) => {
  const filename = safeRootFile(String(request.query.file || ""), AUDIO_EXTENSIONS);
  if (!filename) return sendError(response, 404, "Audio file not found.");
  if (path.extname(filename).toLowerCase() !== ".mp3") return sendError(response, 404, "No embedded cover art.");
  const cover = readId3Tags(filename, true);
  if (!cover.cover) return sendError(response, 404, "No embedded cover art.");
  response.type(cover.coverType || "image/jpeg").send(cover.cover);
});

app.get("/artwork/:filename", (request, response) => {
  const filename = safeRootFile(request.params.filename, IMAGE_EXTENSIONS);
  if (!filename) return sendError(response, 404, "Artwork not found.");
  response.sendFile(filename);
});

app.get("/media/:filename", (request, response) => {
  const filename = safeRootFile(request.params.filename, AUDIO_EXTENSIONS);
  if (!filename) return sendError(response, 404, "Audio file not found.");
  rangeResponse(request, response, filename);
});

app.get("/login", (request, response) => {
  if (!spotifyConfigured()) return response.redirect("/?error=spotify_config");
  const oauthState = crypto.randomBytes(24).toString("hex");
  response.append(
    "Set-Cookie",
    `${SPOTIFY_OAUTH_COOKIE}=${encodeURIComponent(oauthState)}; ${cookieOptions(request, 600)}`,
  );
  const parameters = new URLSearchParams({
    response_type: "code",
    client_id: process.env.SPOTIFY_CLIENT_ID,
    scope: "streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative user-library-read",
    redirect_uri: redirectUri(),
    state: oauthState,
  });
  response.redirect(`https://accounts.spotify.com/authorize?${parameters}`);
});

app.get("/callback", async (request, response) => {
  const { code, state: returnedState, error } = request.query;
  const cookieState = cookieValue(request, SPOTIFY_OAUTH_COOKIE);
  clearCookie(response, request, SPOTIFY_OAUTH_COOKIE);
  if (error) return response.redirect(`/?error=${encodeURIComponent(String(error))}`);
  if (!code || !returnedState || !cookieState) {
    return response.redirect("/?error=oauth_state");
  }
  const received = Buffer.from(String(returnedState));
  const expected = Buffer.from(cookieState);
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    return response.redirect("/?error=oauth_state");
  }
  try {
    const token = await exchangeSpotifyToken({
      grant_type: "authorization_code",
      code: String(code),
      redirect_uri: redirectUri(),
    });
    setSpotifySession(response, request, token);
    return response.redirect("/?connected=spotify");
  } catch {
    return response.redirect("/?error=spotify_token");
  }
});

app.get("/api/config", (request, response) => response.json({
  spotifyConfigured: spotifyConfigured(),
  geniusConfigured: geniusConfigured(),
  appleMusicConfigured: Boolean(
    process.env.APPLE_MUSIC_DEVELOPER_TOKEN
    && !process.env.APPLE_MUSIC_DEVELOPER_TOKEN.startsWith("your_"),
  ),
  supabaseConfigured: Boolean(
    process.env.SUPABASE_URL
    && process.env.SUPABASE_ANON_KEY
    && !process.env.SUPABASE_URL.startsWith("your_")
    && !process.env.SUPABASE_ANON_KEY.startsWith("your_"),
  ),
  supabaseUrl: process.env.SUPABASE_URL || "",
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
  redirectUri: redirectUri(),
}));

app.get("/api/apple-music-token", (request, response) => {
  const developerToken = process.env.APPLE_MUSIC_DEVELOPER_TOKEN || "";
  if (!developerToken || developerToken.startsWith("your_")) {
    return sendError(response, 503, "Apple Music import is not configured on this theleakpage server.");
  }
  response.set("Cache-Control", "no-store");
  return response.json({ developerToken });
});

app.get("/api/token", async (request, response) => {
  try {
    const accessToken = await validSpotifyToken(request, response);
    if (!accessToken) return sendError(response, 401, "Connect Spotify to start playback.");
    response.set("Cache-Control", "no-store");
    return response.json({ access_token: accessToken });
  } catch (error) {
    console.error("Could not refresh Spotify token:", error.message);
    return sendError(response, 401, error.message);
  }
});

app.get("/api/me", async (request, response) => {
  try {
    const profile = await spotifyRequest("/me", {}, request, response);
    return response.json({ id: profile.id, display_name: profile.display_name });
  } catch (error) {
    return sendError(response, error.status || 502, error.message);
  }
});

app.get("/api/spotify/playlists", async (request, response) => {
  try {
    const playlists = [];
    for (let offset = 0; offset < 1000;) {
      const page = await spotifyRequest(`/me/playlists?${new URLSearchParams({ limit: "50", offset: String(offset) })}`, {}, request, response);
      for (const playlist of page.items || []) {
        playlists.push({
          id: playlist.id,
          name: playlist.name,
          cover: playlist.images?.[0]?.url || "",
          url: playlist.external_urls?.spotify || "",
          track_count: playlist.tracks?.total || 0,
        });
      }
      offset += page.items?.length || 0;
      if (!page.next || !page.items?.length) break;
    }
    return response.json({ playlists });
  } catch (error) {
    return sendError(response, error.status || 502, `Could not import Spotify playlists: ${error.message}`);
  }
});

app.get("/api/spotify/albums", async (request, response) => {
  try {
    const albums = [];
    for (let offset = 0; offset < 100000;) {
      const page = await spotifyRequest(`/me/albums?${new URLSearchParams({ limit: "50", offset: String(offset) })}`, {}, request, response);
      for (const item of page.items || []) {
        const album = item.album || item;
        if (!album.id) continue;
        albums.push({
          id: album.id,
          name: album.name || "Unknown album",
          cover: album.images?.[0]?.url || "",
          url: album.external_urls?.spotify || "",
          track_count: album.total_tracks || 0,
        });
      }
      offset += page.items?.length || 0;
      if (!page.next || !page.items?.length) break;
    }
    return response.json({ albums });
  } catch (error) {
    return sendError(response, error.status || 502, `Could not import Spotify saved albums: ${error.message}`);
  }
});

app.get("/api/spotify/album", async (request, response) => {
  const albumId = String(request.query.id || "");
  if (!/^[A-Za-z0-9]{1,100}$/.test(albumId)) return sendError(response, 400, "Choose a valid Spotify album.");
  try {
    const album = await spotifyRequest(`/albums/${albumId}`, {}, request, response);
    const tracks = [];
    let total = 0;
    for (let offset = 0; offset < 100000;) {
      const page = await spotifyRequest(`/albums/${albumId}/tracks?${new URLSearchParams({ limit: "50", offset: String(offset) })}`, {}, request, response);
      total = page.total || total;
      for (const track of page.items || []) {
        if (!track.id) continue;
        tracks.push({
          name: `spotify:${track.id}`,
          title: track.name || "Unknown track",
          artist: (track.artists || []).map((artist) => artist.name).join(", "),
          album: album.name || "",
          duration: Number(track.duration_ms || 0) / 1000,
          artwork: album.images?.[0]?.url || "",
          provider: "spotify",
          url: track.external_urls?.spotify || "",
        });
      }
      offset += page.items?.length || 0;
      if (!page.next || !page.items?.length) break;
    }
    return response.json({ tracks, truncated: total > tracks.length });
  } catch (error) {
    return sendError(response, error.status || 502, `Could not import this Spotify album: ${error.message}`);
  }
});

app.get("/api/spotify/saved-tracks", async (request, response) => {
  try {
    const tracks = [];
    for (let offset = 0; offset < 100000;) {
      const page = await spotifyRequest(`/me/tracks?${new URLSearchParams({ limit: "50", offset: String(offset) })}`, {}, request, response);
      for (const item of page.items || []) {
        const track = item.track;
        if (!track?.id) continue;
        tracks.push({
          name: `spotify:${track.id}`,
          title: track.name || "Unknown track",
          artist: (track.artists || []).map((artist) => artist.name).join(", "),
          album: track.album?.name || "",
          duration: Number(track.duration_ms || 0) / 1000,
          artwork: track.album?.images?.[0]?.url || "",
          provider: "spotify",
          url: track.external_urls?.spotify || "",
        });
      }
      offset += page.items?.length || 0;
      if (!page.next || !page.items?.length) break;
    }
    return response.json({ tracks });
  } catch (error) {
    const message = error.status === 403
      ? "Spotify library access is required. Reconnect Spotify and approve the Liked Songs permission."
      : `Could not load Spotify Liked Songs: ${error.message}`;
    return sendError(response, error.status || 502, message);
  }
});

app.get("/api/spotify/playlist", async (request, response) => {
  const playlistId = String(request.query.id || "");
  if (!/^[A-Za-z0-9]{1,100}$/.test(playlistId)) return sendError(response, 400, "Choose a valid Spotify playlist.");
  try {
    const tracks = [];
    let total = 0;
    for (let offset = 0; offset < 100000;) {
      const page = await spotifyRequest(`/playlists/${playlistId}/items?${new URLSearchParams({ limit: "100", offset: String(offset) })}`, {}, request, response);
      total = page.total || total;
      for (const item of page.items || []) {
        const track = item.item || item.track;
        if (!track?.id) continue;
        tracks.push({
          name: `spotify:${track.id}`,
          title: track.name || "Unknown track",
          artist: (track.artists || []).map((artist) => artist.name).join(", "),
          album: track.album?.name || "",
          duration: Number(track.duration_ms || 0) / 1000,
          artwork: track.album?.images?.[0]?.url || "",
          provider: "spotify",
          url: track.external_urls?.spotify || "",
        });
      }
      offset += page.items?.length || 0;
      if (!page.next || !page.items?.length) break;
    }
    return response.json({ tracks, truncated: total > tracks.length });
  } catch (error) {
    return sendError(response, error.status || 502, `Could not import this Spotify playlist: ${error.message}`);
  }
});

app.get("/api/search", async (request, response) => {
  const query = String(request.query.q || "").trim();
  if (!query || query.length > 160) return sendError(response, 400, "Enter a search term up to 160 characters.");
  try {
    const result = await spotifyRequest(`/search?${new URLSearchParams({ q: query, type: "track", limit: "20" })}`, {}, request, response);
    return response.json({
      tracks: (result.tracks?.items || []).map((track) => ({
        id: track.id,
        uri: track.uri,
        title: track.name,
        artists: track.artists.map((artist) => artist.name),
        album: track.album.name,
        artwork: track.album.images[0]?.url || "",
        duration_ms: track.duration_ms,
      })),
    });
  } catch (error) {
    console.error("Spotify search failed:", error.message);
    return sendError(response, error.status || 502, error.message);
  }
});

app.put("/api/spotify/play", async (request, response) => {
  const deviceId = String(request.query.device_id || "");
  const uris = request.body?.uris;
  const positionMs = request.body?.position_ms ?? 0;
  if (!deviceId || deviceId.length > 256 || !Array.isArray(uris) || uris.length !== 1 || typeof uris[0] !== "string" || !uris[0].startsWith("spotify:track:") || !Number.isSafeInteger(positionMs) || positionMs < 0 || positionMs > 86_400_000) {
    return sendError(response, 400, "Choose a valid Spotify track and connect the browser player.");
  }
  try {
    await spotifyRequest(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
      method: "PUT",
      body: JSON.stringify({ uris, position_ms: positionMs }),
    }, request, response);
    return response.status(204).end();
  } catch (error) {
    const message = error.status === 403
      ? "Full Spotify playback requires Premium. Confirm your account and player device, then try again."
      : error.message;
    return sendError(response, error.status || 502, message);
  }
});

app.get("/api/lyrics", async (request, response) => {
  const artist = String(request.query.artist_name || "").trim();
  const title = String(request.query.track_name || "").trim();
  let duration = Number(request.query.duration);
  if (!title || title.length > 220 || artist.length > 220) {
    return sendError(response, 400, "Choose a song with a valid title before looking up lyrics.");
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration >= 86400) duration = 0;
  try {
    const lookup = async (endpoint, parameters) => {
      const result = await fetch(`https://lrclib.net/api/${endpoint}?${new URLSearchParams(parameters)}`, {
        headers: { "User-Agent": "theleakpage/1.0 (local music player)" },
      });
      if (result.status === 404) return null;
      if (!result.ok) {
        const error = new Error(`LRCLIB returned HTTP ${result.status}.`);
        error.status = result.status;
        error.retryAfter = result.headers.get("retry-after");
        throw error;
      }
      return result.json();
    };
    let lyrics = artist && duration
      ? await lookup("get", { artist_name: artist, track_name: title, duration: String(Math.round(duration)) })
      : null;
    if (!lyrics?.syncedLyrics) {
      const results = await lookup("search", {
        track_name: title,
        ...(artist ? { artist_name: artist } : {}),
      }) || [];
      if (!Array.isArray(results)) throw new Error("LRCLIB returned an unexpected search response.");
      const normalize = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      let matches = results.filter((item) => normalize(item.trackName) === normalize(title));
      const exactArtist = matches.filter((item) => artist && normalize(item.artistName).includes(normalize(artist)));
      if (exactArtist.length) matches = exactArtist;
      matches.sort((first, second) => {
        const firstDiff = duration ? Math.abs(Number(first.duration || 0) - duration) : 0;
        const secondDiff = duration ? Math.abs(Number(second.duration || 0) - duration) : 0;
        return Number(Boolean(second.syncedLyrics)) - Number(Boolean(first.syncedLyrics)) || firstDiff - secondDiff;
      });
      let selected = matches[0] || null;
      if (selected && duration) {
        const difference = Math.abs(Number(selected.duration || duration) - duration);
        if (difference > Math.max(8, duration * 0.06)) selected = null;
      }
      if (selected && (!lyrics || !lyrics.syncedLyrics)) lyrics = selected;
    }
    return response.json({
      syncedLyrics: lyrics?.syncedLyrics || null,
      plainLyrics: lyrics?.plainLyrics || null,
      source: "LRCLIB",
      notFound: !lyrics,
    });
  } catch (error) {
    console.error("LRCLIB lookup failed:", error.message);
    const status = error.status === 429 || error.status === 503 ? error.status : 502;
    if (error.retryAfter && /^\d+$/.test(error.retryAfter)) response.set("Retry-After", error.retryAfter);
    return sendError(response, status, `Could not load LRCLIB lyrics: ${error.message}`);
  }
});

app.get("/api/genius", async (request, response) => {
  const query = String(request.query.q || "").trim();
  if (!query || query.length > 220) return sendError(response, 400, "Choose a song before searching Genius.");
  if (!geniusConfigured()) return response.json({ configured: false, song: null });
  try {
    const url = new URL("https://api.genius.com/search");
    url.searchParams.set("q", query);
    const result = await fetch(url, { headers: { Authorization: `Bearer ${process.env.GENIUS_ACCESS_TOKEN}` } });
    if (!result.ok) throw new Error(`Genius returned HTTP ${result.status}.`);
    const data = await result.json();
    const hit = data.response?.hits?.[0]?.result;
    return response.json({
      configured: true,
      song: hit ? { title: hit.title, artist: hit.primary_artist?.name || "", url: hit.url } : null,
    });
  } catch (error) {
    console.error("Genius search failed:", error.message);
    return sendError(response, 502, `Could not search Genius: ${error.message}`);
  }
});

app.post("/api/logout", (request, response) => {
  clearCookie(response, request, SPOTIFY_SESSION_COOKIE);
  response.json({ ok: true });
});

app.get("/", (request, response) => response.sendFile(path.join(ROOT, "index.html")));
app.get("/styles.css", (request, response) => response.sendFile(path.join(ROOT, "styles.css")));
app.get("/app.js", (request, response) => response.sendFile(path.join(ROOT, "app.js")));
app.get("/theleakpage-logo.png", (request, response) => response.sendFile(path.join(ROOT, "theleakpage-logo.png")));
app.use((request, response) => response.status(404).json({ error: "Not found." }));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(PORT, "127.0.0.1", () => {
    console.log(`Afterhours is running at http://127.0.0.1:${PORT}`);
    if (!spotifyConfigured()) console.log("Add Spotify credentials to .env and restart to enable Spotify playback.");
  });
}

export { app };
