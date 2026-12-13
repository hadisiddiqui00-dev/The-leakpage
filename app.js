const audioA = document.querySelector("#deck-a-audio");
const audioB = document.querySelector("#deck-b-audio");
const trackList = document.querySelector("#track-list");
const searchInput = document.querySelector("#search-input");
const dialogs = {
  nowPlaying: document.querySelector("#now-playing-dialog"),
  mixer: document.querySelector("#mixer-dialog"),
  lyrics: document.querySelector("#lyrics-dialog"),
  metadata: document.querySelector("#metadata-dialog"),
  createPlaylist: document.querySelector("#playlist-dialog"),
  addPlaylist: document.querySelector("#add-to-playlist-dialog"),
  import: document.querySelector("#import-dialog"),
  account: document.querySelector("#account-dialog"),
};

const state = {
  tracks: [],
  privateTracks: [],
  spotifyConnected: false,
  spotifyTracks: [],
  spotifyPlayer: null,
  spotifyDeviceId: null,
  spotifyTrack: null,
  spotifyPlayerState: null,
  spotifyPositionMs: 0,
  spotifyPollTimer: null,
  spotifyConfigured: false,
  appleMusicConfigured: false,
  appleMusicInstance: null,
  applePlaylists: [],
  aiLyricsConfigured: false,
  supabaseConfigured: false,
  supabaseClient: null,
  authSubscription: null,
  geniusConfigured: false,
  playbackSource: "local",
  localSyncTimer: null,
  autoMixEnabled: false,
  autoMixPlanning: false,
  autoMixGeneration: 0,
  autoMixRetryAt: 0,
  lyricsScan: null,
  lyricsCacheDb: null,
  view: "overview",
  playlistId: null,
  selectedArtist: "don",
  followedArtists: new Set(readStored("afterhours-followed-artists", [])),
  currentId: null,
  deckBId: null,
  liked: new Set(readStored("afterhours-liked", [])),
  playlists: readStored("afterhours-playlists", []),
  recent: readStored("afterhours-recent", []),
  lyricsFiles: [],
  importedLyrics: readStored("afterhours-lyrics", {}),
  metadata: readStored("afterhours-metadata", {}),
  artworkFiles: [],
  loadedLyrics: null,
  lyricLines: [],
  lyricsTargetId: null,
  lastRenderedView: null,
  lyricSync: null,
  lastAutoScrolledLyric: null,
  lastExpandedAutoScrolledLyric: null,
  editingTrackId: null,
  editingArtwork: "",
  shuffle: false,
  repeat: false,
  sort: "title-asc",
  playlistCoverDraft: "",
  audioContext: null,
  decks: {},
  queuedPlaylistTrack: null,
  autoMixTimer: null,
  autoMixAnimation: null,
  rhythmCache: new Map(),
};

const coverStyles = [
  "linear-gradient(140deg,#a50012,#292929 57%,#090909)",
  "linear-gradient(140deg,#e11c2c,#501018 58%,#0a0a0a)",
  "linear-gradient(140deg,#777777,#343434 55%,#111111)",
  "linear-gradient(140deg,#b61525,#3d1218 58%,#101010)",
  "linear-gradient(140deg,#eeeeee,#4c4c4c 55%,#111111)",
  "linear-gradient(140deg,#6e0d18,#261013 58%,#080808)",
  "linear-gradient(140deg,#a8a8a8,#513b3e 58%,#151515)",
];

const featuredArtists = [
  {
    id: "don",
    name: "Don Toliver",
    monogram: "DT",
    color: "#e7a775",
    role: "THE MELODIC ONE",
    description: "Hazy melodies, elastic hooks, and late-night Houston energy. Don makes the space between rap and R&B feel like its own world.",
    tags: ["melodic", "psychedelic", "after-hours"],
    tracks: ["No Idea", "After Party"],
    spotifySearch: "Don Toliver",
  },
  {
    id: "ken",
    name: "Ken Carson",
    monogram: "K!",
    color: "#ef5261",
    role: "THE RAGE ARCHITECT",
    description: "Distorted synths, blown-out bass, and mosh-pit momentum. Ken turns maximalist rage production into a world of its own.",
    tags: ["rage", "distorted", "high voltage"],
    tracks: ["Fighting My Demons", "Jennifer's Body"],
    spotifySearch: "Ken Carson",
  },
  {
    id: "osama",
    name: "OsamaSon",
    monogram: "OS",
    color: "#a98aff",
    role: "THE LEFT-FIELD CATALYST",
    description: "A fast-rising voice in underground rap, built for blown speakers: woozy textures, heavy low end, and unpredictable turns.",
    tags: ["underground", "bass-heavy", "unpredictable"],
    tracks: ["Troop", "Withdrawals"],
    spotifySearch: "OsamaSon",
  },
  {
    id: "che",
    name: "Che",
    monogram: "CH",
    color: "#74d8be",
    role: "THE SHAPE-SHIFTER",
    description: "A playful, shape-shifting approach to underground rap, where bright ideas, off-center flows, and sharp production collide.",
    tags: ["experimental", "playful", "Atlanta"],
    tracks: ["MILEY CYRUS", "Agenda"],
    spotifySearch: "Che",
  },
  {
    id: "carti",
    name: "Playboi Carti",
    monogram: "00",
    color: "#f34752",
    role: "THE CULTURE-SETTER",
    description: "From melodic minimalism to punk-charged distortion, Carti keeps reinventing his sound—and reshaping the conversation around it.",
    tags: ["boundary-pushing", "punk energy", "iconic"],
    tracks: ["Sky", "Stop Breathing"],
    spotifySearch: "Playboi Carti",
  },
];

function readStored(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch (error) {
    console.warn(`Could not read ${key} from local storage.`, error);
    return fallback;
  }
}

function saveStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Could not save ${key} to local storage.`, error);
    showToast("Could not save this change on your device.");
    return false;
  }
}

function applyBrightness(mode) {
  const normalized = mode === "diurnal" ? "diurnal" : "nocturnal";
  document.documentElement.dataset.theme = normalized;
  const button = document.querySelector("#brightness-toggle");
  const label = document.querySelector("#brightness-label");
  if (button) {
    const opposite = normalized === "diurnal" ? "nocturnal" : "diurnal";
    button.setAttribute("aria-label", `Switch to ${opposite} brightness`);
    button.setAttribute("title", `Switch to ${opposite} mode`);
  }
  if (label) label.textContent = normalized === "diurnal" ? "Diurnal" : "Nocturnal";
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute("content", normalized === "diurnal" ? "#f3f0e8" : "#09090b");
  return normalized;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function titleOf(track) {
  return track?.title || track?.name?.replace(/\.[^.]+$/, "") || "Unknown track";
}

function currentTrackKey() {
  return state.playbackSource === "spotify" ? `spotify:${state.spotifyTrack?.id || ""}` : state.currentId;
}

function currentTrackForLyrics() {
  const selected = state.tracks.find((track) => track.name === state.lyricsTargetId);
  if (selected) return selected;
  const selectedSpotify = state.spotifyTracks.find((track) => `spotify:${track.id}` === state.lyricsTargetId);
  if (selectedSpotify) return { ...selectedSpotify, spotify: true, name: `spotify:${selectedSpotify.id}` };
  if (state.playbackSource === "spotify" && state.spotifyTrack) {
    return {
      ...state.spotifyTrack,
      name: currentTrackKey(),
      title: state.spotifyTrack.title,
      artist: state.spotifyTrack.artists.join(", "),
      album: state.spotifyTrack.album,
      artwork: state.spotifyTrack.artwork,
      duration: state.spotifyTrack.duration_ms / 1000,
      spotify: true,
      id: state.spotifyTrack.id,
    };
  }
  return state.tracks.find((track) => track.name === state.currentId) || null;
}

function playbackSeconds() {
  return state.playbackSource === "spotify"
    ? state.spotifyPositionMs / 1000
    : audioA.currentTime;
}

function audioURL(track) {
  if (track.localObjectUrl) return track.localObjectUrl;
  return `/media/${encodeURIComponent(track.name)}`;
}

function findTrack(name) {
  return state.tracks.find((track) => track.name === name) || null;
}

function privateMusicDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("theleakpage-private-music", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("tracks", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open private music storage."));
  });
}

async function readPrivateTracks() {
  const database = await privateMusicDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction("tracks", "readonly").objectStore("tracks").getAll();
    request.onsuccess = () => {
      database.close();
      resolve(request.result.map((item) => ({
        name: `private:${item.id}`,
        title: item.title,
        artist: item.artist || "",
        album: item.album || "",
        fileName: item.fileName,
        size: item.blob.size,
        hasCover: false,
        isUserUpload: true,
        visibility: "private",
        localObjectUrl: URL.createObjectURL(item.blob),
      })));
    };
    request.onerror = () => {
      database.close();
      reject(request.error || new Error("Could not read private songs."));
    };
  });
}

async function storePrivateTrack(file) {
  const database = await privateMusicDatabase();
  const item = { id: crypto.randomUUID(), title: file.name.replace(/\.[^.]+$/, ""), fileName: file.name, blob: file };
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("tracks", "readwrite");
    transaction.objectStore("tracks").add(item);
    transaction.oncomplete = () => { database.close(); resolve(item); };
    transaction.onerror = () => { database.close(); reject(transaction.error || new Error("Could not save this private song.")); };
    transaction.onabort = () => { database.close(); reject(transaction.error || new Error("Private music storage is full or unavailable.")); };
  });
}

function lyricsCacheDatabase() {
  if (state.lyricsCacheDb) return state.lyricsCacheDb;
  state.lyricsCacheDb = new Promise((resolve, reject) => {
    const request = indexedDB.open("theleakpage-lyrics-cache", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("lyrics", { keyPath: "trackName" });
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        state.lyricsCacheDb = null;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      state.lyricsCacheDb = null;
      reject(request.error || new Error("Could not open lyrics cache."));
    };
  });
  return state.lyricsCacheDb;
}

async function readLyricsCache(trackName) {
  if (typeof trackName !== "string" || !trackName) {
    throw new Error("A track name is required to read cached lyrics.");
  }
  const database = await lyricsCacheDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction("lyrics", "readonly").objectStore("lyrics").get(trackName);
    request.onsuccess = () => {
      const entry = request.result;
      resolve(entry && (!entry.expiresAt || entry.expiresAt > Date.now()) ? entry.result : null);
    };
    request.onerror = () => {
      reject(request.error || new Error("Could not read cached lyrics."));
    };
  });
}

async function writeLyricsCache(trackName, result) {
  if (typeof trackName !== "string" || !trackName) {
    throw new Error("A track name is required to cache lyrics.");
  }
  const database = await lyricsCacheDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("lyrics", "readwrite");
    transaction.objectStore("lyrics").put({
      trackName,
      result,
      expiresAt: result.notFound ? Date.now() + 7 * 24 * 60 * 60 * 1000 : 0,
    });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => {
      reject(transaction.error || new Error("Could not cache lyrics."));
    };
    transaction.onabort = () => {
      reject(transaction.error || new Error("Lyrics cache write was aborted."));
    };
  });
}

function getMetadata(track) {
  return state.metadata[track.name] || {};
}

function artistOf(track) {
  return getMetadata(track).artist ?? track.artist ?? track.artists?.join(", ") ?? "";
}

function albumOf(track) {
  return getMetadata(track).album ?? track.album ?? "";
}

function coverURL(track) {
  const override = getMetadata(track).artwork;
  if (override) return override;
  if (track.artwork) return track.artwork;
  return track.hasCover ? `/api/cover?file=${encodeURIComponent(track.name)}` : "";
}

function setLyricsArtwork(track) {
  const artwork = track.spotify ? track.artwork : coverURL(track);
  const modal = document.querySelector("#lyrics-dialog");
  if (artwork) modal.style.setProperty("--lyrics-artwork", `url(${JSON.stringify(artwork)})`);
  else modal.style.removeProperty("--lyrics-artwork");
}

function coverMarkup(track) {
  const cover = coverURL(track);
  const initial = escapeHTML(titleOf(track).slice(0, 1).toUpperCase());
  return `<div class="track-cover" style="background:${coverStyles[coverIndex(track)]}"><span>${initial}</span>${cover ? `<img src="${escapeHTML(cover)}" alt="" loading="lazy">` : ""}</div>`;
}

function coverIndex(track) {
  let hash = 0;
  for (const char of titleOf(track)) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) % coverStyles.length;
}

function normalizeTitle(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.[^.]+$/, "")
    .replace(/\s*\(\d+\)\s*$/, "")
    .replace(/\s*[-–—]\s*(official|audio|lyrics?|visualizer).*$/i, "")
    .replace(/\s*\((feat|ft)\.?.*$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function similarity(left, right) {
  if (left === right) return 1;
  if (!left || !right) return 0;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}

function getTrackLyrics(track) {
  const target = normalizeTitle(titleOf(track));
  const exact = state.importedLyrics[track.name];
  if (exact) {
    return {
      name: exact.name || titleOf(track),
      text: typeof exact === "string" ? exact : exact.text,
      imported: true,
      score: 1,
    };
  }
  const imported = Object.entries(state.importedLyrics).find(([name]) => normalizeTitle(name) === target);
  if (imported) return { name: imported[0], text: typeof imported[1] === "string" ? imported[1] : imported[1].text, imported: true, score: 1 };
  const filename = state.lyricsFiles
    .map((name) => ({ name, score: similarity(target, normalizeTitle(name)) }))
    .sort((a, b) => b.score - a.score)[0];
  if (!filename || filename.score < 0.78) return null;
  return { ...filename, imported: false };
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function formatDurationSummary(seconds, totalTracks, knownTracks) {
  if (totalTracks && knownTracks < totalTracks) return `${knownTracks}/${totalTracks} durations loaded`;
  if (!seconds) return "duration unavailable";
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours} hr ${minutes} min total` : `${minutes} min total`;
}

function updateDurationSummary(tracks = activeTracks()) {
  const known = tracks.filter((track) => Number.isFinite(track.duration) && track.duration > 0);
  const total = known.reduce((sum, track) => sum + track.duration, 0);
  const summary = formatDurationSummary(total, tracks.length, known.length);
  document.querySelector("#section-count").textContent = tracks.length ? `${tracks.length} · ${summary}` : "0";
  if (state.view === "playlist") {
    const playlistDuration = document.querySelector("#playlist-banner-duration");
    if (!playlistDuration.hidden) {
      const playlist = state.playlists.find((item) => item.id === state.playlistId);
      const playlistTracks = getPlaylistTracks(playlist);
      const playlistKnown = playlistTracks.filter((track) => Number.isFinite(track.duration) && track.duration > 0);
      playlistDuration.textContent = `${playlistTracks.length} songs · ${formatDurationSummary(playlistKnown.reduce((sum, track) => sum + track.duration, 0), playlistTracks.length, playlistKnown.length)}`;
    }
  }
}

async function calculateLibraryDurations() {
  const tracks = [...state.tracks].filter((track) => !Number.isFinite(track.duration) || track.duration <= 0);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, tracks.length) }, async () => {
    while (cursor < tracks.length) {
      const track = tracks[cursor];
      cursor += 1;
      try {
        const duration = await probeTrackDuration(track);
        const cell = [...document.querySelectorAll(".track-duration")].find((element) => element.dataset.duration === track.name);
        if (cell) cell.textContent = formatTime(duration);
      } catch (error) {
        console.warn(`Could not calculate duration for ${titleOf(track)}.`, error);
      }
      updateDurationSummary();
    }
  });
  await Promise.all(workers);
  if (state.sort === "duration") render();
}

function activeTracks() {
  let tracks = [...state.tracks];
  if (state.view === "favorites") tracks = tracks.filter((track) => state.liked.has(track.name));
  if (state.view === "recent") tracks = state.recent.map((name) => state.tracks.find((track) => track.name === name)).filter(Boolean);
  if (state.view === "playlist") {
    const playlist = state.playlists.find((item) => item.id === state.playlistId);
    tracks = getPlaylistTracks(playlist);
  }
  if (state.view === "add-music") tracks = tracks.filter((track) => track.isUserUpload);
  const query = searchInput.value.trim().toLocaleLowerCase();
  if (query) tracks = tracks.filter((track) => `${titleOf(track)} ${artistOf(track)} ${albumOf(track)}`.toLocaleLowerCase().includes(query));
  if (state.sort === "title-asc") tracks.sort((a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base" }));
  else if (state.sort === "title-desc") tracks.sort((a, b) => titleOf(b).localeCompare(titleOf(a), undefined, { sensitivity: "base" }));
  else if (state.sort === "artist") tracks.sort((a, b) =>
    artistOf(a).localeCompare(artistOf(b), undefined, { sensitivity: "base" })
    || titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base" }));
  else if (state.sort === "duration") tracks.sort((a, b) => (a.duration || Infinity) - (b.duration || Infinity));
  return tracks;
}

function getPlaylistTracks(playlist) {
  return (playlist?.tracks || [])
    .map((track) => typeof track === "string" ? findTrack(track) : track)
    .filter(Boolean);
}

function viewTitle() {
  if (state.view === "overview") return "Overview";
  if (state.view === "favorites") return "Liked songs";
  if (state.view === "recent") return "Recently played";
  if (state.view === "playlist") return state.playlists.find((playlist) => playlist.id === state.playlistId)?.name || "Playlist";
  if (state.view === "add-music") return "Your uploads";
  return "All tracks";
}

function render() {
  const tracks = activeTracks();
  const title = viewTitle();
  const addingMusic = state.view === "add-music";
  const overview = state.view === "overview";
  if (state.lastRenderedView !== state.view) {
    const mainContent = document.querySelector(".main-content");
    mainContent.classList.remove("view-enter");
    void mainContent.offsetWidth;
    mainContent.classList.add("view-enter");
    state.lastRenderedView = state.view;
  }
  document.querySelector("#overview-view").hidden = !overview;
  document.querySelector("#hero-section").hidden = addingMusic || overview;
  document.querySelector("#quick-row").hidden = addingMusic || overview;
  document.querySelector("#track-section").hidden = addingMusic || overview;
  document.querySelector("#add-music-view").hidden = !addingMusic;
  const playlist = state.view === "playlist" ? state.playlists.find((item) => item.id === state.playlistId) : null;
  const playlistBanner = document.querySelector("#playlist-banner");
  playlistBanner.hidden = !playlist;
  if (playlist) {
    document.querySelector("#playlist-banner-name").textContent = playlist.name;
    const playlistTracks = getPlaylistTracks(playlist);
    const totalDuration = playlistTracks.reduce((total, track) => total + (track.duration || 0), 0);
    document.querySelector("#playlist-banner-duration").textContent = `${playlistTracks.length} songs · ${formatDurationSummary(totalDuration, playlistTracks.length, playlistTracks.filter((track) => track.duration > 0).length)}`;
    const cover = document.querySelector("#playlist-banner-cover");
    cover.innerHTML = playlist.cover
      ? `<img src="${escapeHTML(playlist.cover)}" alt="">`
      : `<span>${escapeHTML(playlist.name.slice(0, 1).toUpperCase())}</span>`;
    cover.style.background = playlist.cover ? "" : coverStyles[Math.abs([...playlist.name].reduce((hash, char) => hash * 31 + char.charCodeAt(0), 0)) % coverStyles.length];
  }
  document.querySelector("#page-title").innerHTML = state.view === "all"
    ? "Your sound.<br><span>Your rules.</span>"
    : `${escapeHTML(title)}<br><span>Made yours.</span>`;
  document.querySelector("#page-description").innerHTML = state.view === "all"
    ? "Every track you’ve collected, in one place.<br>Press play and make it yours."
    : `${tracks.length} track${tracks.length === 1 ? "" : "s"} in this space.<br>Press play and make it yours.`;
  document.querySelector("#section-title").firstChild.textContent = `${title} `;
  document.querySelector("#section-count").textContent = `${tracks.length}`;
  updateDurationSummary(tracks);
  document.querySelector("#track-count").textContent = state.tracks.length;
  document.querySelector("#liked-count").textContent = `${state.liked.size} track${state.liked.size === 1 ? "" : "s"}`;
  document.querySelector("#library-caption").textContent = `${state.tracks.length} tracks at your fingertips`;
  document.querySelector("#empty-state").hidden = tracks.length > 0;
  renderOverview();

  trackList.innerHTML = tracks.map((track, index) => {
    const current = currentTrackKey() === track.name;
    const liked = state.liked.has(track.name);
    const artist = artistOf(track) || "Artist not tagged · edit details";
    const imported = track.provider === "spotify" || track.provider === "apple";
    return `<div class="track-row track-row-enter${current ? " is-playing" : ""}" data-track="${escapeHTML(track.name)}" style="--row-index:${Math.min(index % 14, 13)}">
      <span class="track-number-cell"><span class="track-number-text">${String(index + 1).padStart(2, "0")}</span><span class="track-play-indicator">▶</span></span>
      <div class="track-info">${coverMarkup(track)}<div class="track-title-block"><span class="track-title">${escapeHTML(titleOf(track))}</span><span class="track-artist">${escapeHTML(artist)}</span><span class="track-album-mobile">${escapeHTML(albumOf(track) || "Album not tagged")}</span></div></div>
      <span class="album-name album-col">${escapeHTML(albumOf(track) || "Album not tagged")}</span>
      <span class="added-date date-col">${imported ? escapeHTML(track.provider === "spotify" ? "SPOTIFY" : "APPLE MUSIC") : escapeHTML((track.fileName || track.name).split(".").pop().toUpperCase())}</span>
      <span class="track-duration" data-duration="${escapeHTML(track.name)}">${track.duration ? formatTime(track.duration) : "—"}</span>
      <div class="track-actions">${track.provider === "spotify"
        ? `<button class="row-action" data-action="play" aria-label="Play ${escapeHTML(titleOf(track))} on this website">▶</button><a class="row-action imported-link" href="${escapeHTML(track.url || "#")}" target="_blank" rel="noopener noreferrer" aria-label="Open ${escapeHTML(titleOf(track))} in Spotify">↗</a>`
        : track.provider === "apple"
          ? `<a class="row-action imported-link" href="${escapeHTML(track.url || "#")}" target="_blank" rel="noopener noreferrer" aria-label="Open ${escapeHTML(titleOf(track))} in Apple Music">↗</a>`
        : `
        <button class="row-action${liked ? " liked" : ""}" data-action="like" aria-label="${liked ? "Unlike" : "Like"} ${escapeHTML(titleOf(track))}">${liked ? "♥" : "♡"}</button>
        <button class="row-action" data-action="lyrics" aria-label="Add lyrics to ${escapeHTML(titleOf(track))}">♫</button>
        <button class="row-action" data-action="edit" aria-label="Edit artist and cover for ${escapeHTML(titleOf(track))}">✎</button>
        <button class="row-action" data-action="playlist" aria-label="Add ${escapeHTML(titleOf(track))} to a playlist">＋</button>
        <a class="row-action download-row" data-action="download" href="${audioURL(track)}" download="${escapeHTML(track.fileName || track.name)}" aria-label="Download ${escapeHTML(titleOf(track))}">↓</a>`}
      </div>
    </div>`;
  }).join("");

  document.querySelectorAll(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.view === state.view));
  document.querySelector("#sort-select").value = state.sort;
  renderPlaylists();
  renderUserUploads();
  renderPlayer();
  renderDeckBOptions();
  if (document.querySelector("#now-playing-dialog").open) renderExpandedQueue();
}

function renderUserUploads() {
  const uploads = state.tracks.filter((track) => track.isUserUpload);
  document.querySelector("#upload-count").textContent = String(uploads.length);
  document.querySelector("#upload-list").innerHTML = uploads.length
    ? uploads.map((track) => `<article class="upload-song-row">
        <div class="upload-song-cover">${escapeHTML(titleOf(track).slice(0, 1).toUpperCase())}</div>
        <div class="upload-song-info"><strong>${escapeHTML(titleOf(track))}</strong><small>${escapeHTML(track.artist || track.fileName || track.name)}</small></div>
        <span class="visibility-badge ${track.visibility === "public" ? "is-public" : "is-private"}">${track.visibility === "public" ? "PUBLIC" : "PRIVATE"}</span>
        <button class="upload-play-button" data-play-upload="${escapeHTML(track.name)}" aria-label="Play ${escapeHTML(titleOf(track))}">▶</button>
      </article>`).join("")
    : `<div class="upload-empty"><span>♫</span><strong>No songs added yet</strong><p>Your uploaded audio will appear here.</p></div>`;
}

function playingTrack() {
  if (state.playbackSource === "spotify" && state.spotifyTrack) {
    const track = state.spotifyTrack;
    return {
      ...track,
      name: `spotify:${track.id}`,
      artist: track.artists.join(", "),
      duration: track.duration_ms / 1000,
      spotify: true,
    };
  }
  return state.tracks.find((track) => track.name === state.currentId) || null;
}

function renderOverview() {
  const track = playingTrack();
  renderArtistStation();
  document.querySelector("#overview-library-count").textContent = String(state.tracks.length);
  const card = document.querySelector("#overview-now-playing");
  const cover = document.querySelector("#overview-cover");
  document.querySelector("#overview-track-title").textContent = track ? titleOf(track) : "Your next favorite starts here";
  document.querySelector("#overview-track-subtitle").textContent = track
    ? [artistOf(track) || "Artist not tagged", albumOf(track)].filter(Boolean).join(" · ")
    : "Choose a track from your library";
  const artwork = track ? (track.spotify ? track.artwork : coverURL(track)) : "";
  cover.style.background = track && !track.spotify ? coverStyles[coverIndex(track)] : "";
  cover.innerHTML = artwork
    ? `<img src="${escapeHTML(artwork)}" alt="" loading="lazy">`
    : "<span>♪</span>";
  card.classList.toggle("has-track", Boolean(track));
  const recent = state.recent
    .map((name) => state.tracks.find((item) => item.name === name))
    .filter(Boolean)
    .slice(0, 6);
  const suggestions = recent.length ? recent : state.tracks.slice(0, 6);
  document.querySelector("#overview-recent-list").innerHTML = suggestions.length
    ? suggestions.map((item) => `<button class="overview-track-tile" type="button" data-overview-play="${escapeHTML(item.name)}">${coverMarkup(item)}<span><strong>${escapeHTML(titleOf(item))}</strong><small>${escapeHTML(artistOf(item) || "Artist not tagged")}</small></span><i>▶</i></button>`).join("")
    : `<div class="overview-empty glass-surface"><strong>Your music starts here</strong><p>Add MP3 files to build a personal library. Your files stay in this browser.</p><button class="primary-button" type="button" data-overview-add>＋ Add MP3 files</button></div>`;
}

function renderArtistStation() {
  const selectedIndex = Math.max(0, featuredArtists.findIndex((artist) => artist.id === state.selectedArtist));
  const artist = featuredArtists[selectedIndex];
  const artistName = artist.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const artistPattern = new RegExp(`\\b${artistName}\\b`, "i");
  const artistFilenamePattern = new RegExp(`^\\s*${artistName}(?:\\s*[-–—:]|\\s+by\\s+)`, "i");
  const matchingTracks = state.tracks.filter((track) => {
    const searchable = [titleOf(track), track.name, track.fileName].filter(Boolean).join(" ");
    const taggedArtist = artistOf(track);
    return artistPattern.test(taggedArtist)
      || [track.name, track.fileName].some((filename) => artistFilenamePattern.test(filename || ""))
      || artist.tracks.some((title) => new RegExp(`\\b${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(searchable));
  });
  const matches = [...new Map(matchingTracks.map((track) => [titleOf(track).toLowerCase(), track])).values()];
  const hasLocalTracks = matches.length > 0;
  const spotifySearch = `https://open.spotify.com/search/${encodeURIComponent(artist.spotifySearch)}`;

  document.querySelector("#artist-tabs").innerHTML = featuredArtists.map((item, index) => `
    <button class="artist-tab${item.id === artist.id ? " is-active" : ""}" type="button" role="tab"
      aria-selected="${item.id === artist.id}" aria-controls="artist-feature" data-artist-id="${item.id}">
      <span>${String(index + 1).padStart(2, "0")}</span>${escapeHTML(item.name)}
    </button>`).join("");
  document.querySelector("#artist-position").textContent = `${String(selectedIndex + 1).padStart(2, "0")} / ${String(featuredArtists.length).padStart(2, "0")}`;
  document.querySelector("#artist-feature").style.setProperty("--artist-accent", artist.color);
  document.querySelector("#artist-feature").innerHTML = `
    <div class="artist-art" aria-hidden="true">
      <span class="artist-art-orbit"></span><span class="artist-art-monogram">${escapeHTML(artist.monogram)}</span>
      <span class="artist-art-index">ARTIST<br>NO. ${String(selectedIndex + 1).padStart(2, "0")}</span>
      <span class="artist-art-stamp">NEW<br>GEN</span>
    </div>
    <div class="artist-copy">
      <div class="artist-role"><span></span>${escapeHTML(artist.role)}</div>
      <h2>${escapeHTML(artist.name)}<span>.</span></h2>
      <p>${escapeHTML(artist.description)}</p>
      <div class="artist-tags">${artist.tags.map((tag) => `<span>${escapeHTML(tag)}</span>`).join("")}</div>
      <div class="artist-actions">
        ${hasLocalTracks
          ? `<button class="artist-play-button" type="button" data-artist-play="${escapeHTML(matches[0].name)}"><span>▶</span> PLAY FROM YOUR LIBRARY</button>`
          : `<a class="artist-play-button" href="${spotifySearch}" target="_blank" rel="noopener noreferrer"><span>↗</span> LISTEN ON SPOTIFY</a>`}
        <button class="artist-follow-button${state.followedArtists.has(artist.id) ? " is-following" : ""}" type="button" data-artist-follow="${artist.id}" aria-pressed="${state.followedArtists.has(artist.id)}">${state.followedArtists.has(artist.id) ? "FOLLOWING ✓" : "+ FOLLOW"}</button>
      </div>
      <div class="artist-track-shelf">
        <span>${hasLocalTracks ? "IN YOUR ROTATION" : "START HERE"}</span>
        <div>${hasLocalTracks
          ? matches.slice(0, 3).map((item) => `<button type="button" data-artist-play="${escapeHTML(item.name)}">${escapeHTML(titleOf(item))}<i>▶</i></button>`).join("")
          : artist.tracks.map((title) => `<a href="${`https://open.spotify.com/search/${encodeURIComponent(`${artist.spotifySearch} ${title}`)}`}" target="_blank" rel="noopener noreferrer">${escapeHTML(title)}<i>↗</i></a>`).join("")}
        </div>
      </div>
    </div>`;
}

async function addMusicFiles(files, { visibility: requestedVisibility } = {}) {
  const selected = [...files];
  if (!selected.length) return;
  const visibility = requestedVisibility || document.querySelector("#music-visibility").value;
  const status = document.querySelector("#upload-status");
  const allowedExtensions = new Set([".mp3", ".wav", ".m4a", ".flac", ".ogg"]);
  let added = 0;
  for (const file of selected) {
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!allowedExtensions.has(extension)) {
      status.textContent = `${file.name}: choose an MP3, WAV, M4A, FLAC, or OGG file.`;
      continue;
    }
    if (file.size <= 0 || file.size > 100 * 1024 * 1024) {
      status.textContent = `${file.name}: audio must be smaller than 100 MB.`;
      continue;
    }
    status.textContent = `Adding ${file.name}…`;
    try {
      let track;
      if (visibility === "private") {
        const saved = await storePrivateTrack(file);
        track = {
          name: `private:${saved.id}`,
          title: saved.title,
          artist: "",
          album: "",
          fileName: saved.fileName,
          size: file.size,
          hasCover: false,
          isUserUpload: true,
          visibility: "private",
          localObjectUrl: URL.createObjectURL(file),
        };
      } else {
        const response = await fetch(`/api/uploads?filename=${encodeURIComponent(file.name)}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || `Upload failed (${response.status}).`);
        track = result;
      }
      if (!findTrack(track.name)) state.tracks.push(track);
      added += 1;
    } catch (error) {
      console.error(`Could not add ${file.name}.`, error);
      status.textContent = `${file.name}: ${error.message}`;
    }
  }
  render();
  status.textContent = added
    ? `${added} song${added === 1 ? "" : "s"} added to your ${visibility} library.`
    : "No songs were added. Check the selected file and try again.";
  if (added) showToast(`Added ${added} song${added === 1 ? "" : "s"} to theleakpage.`);
}

function getDisplayArtist(track) {
  return artistOf(track) || "Artist not tagged";
}

function renderPlaylists() {
  const nav = document.querySelector("#playlist-nav");
  nav.innerHTML = state.playlists.map((playlist) => `<button class="playlist-link${state.view === "playlist" && state.playlistId === playlist.id ? " active" : ""}" data-playlist="${escapeHTML(playlist.id)}"><span class="playlist-square"${playlist.cover ? ` style="background-image:url('${escapeHTML(playlist.cover)}')"` : ""}>${playlist.cover ? "" : "♫"}</span><span>${escapeHTML(playlist.name)}${playlist.provider ? `<small class="playlist-source">${playlist.provider === "spotify" ? "SPOTIFY" : "APPLE MUSIC"}</small>` : ""}</span></button>`).join("");
}

function renderImportedPlaylists(provider, playlists) {
  const list = document.querySelector(`#${provider}-import-list`);
  list.innerHTML = playlists.length
    ? playlists.map((playlist) => `<button class="import-playlist-option" type="button" data-import-provider="${provider}" data-import-id="${escapeHTML(playlist.id)}" data-import-cover="${escapeHTML(playlist.cover || "")}" data-import-url="${escapeHTML(playlist.url || "")}">
        <span class="import-playlist-cover"${playlist.cover ? ` style="background-image:url('${escapeHTML(playlist.cover)}')"` : ""}>${playlist.cover ? "" : "♫"}</span>
        <span class="import-playlist-copy"><strong>${escapeHTML(playlist.name)}</strong><small>${Number(playlist.track_count || 0)} songs</small></span>
        <span class="import-playlist-action">Import ↗</span>
      </button>`).join("")
    : `<p class="import-empty">No playlists were found on this account.</p>`;
}

function renderImportedAlbums(albums) {
  const list = document.querySelector("#spotify-album-import-list");
  list.innerHTML = albums.length
    ? albums.map((album) => `<button class="import-playlist-option" type="button" data-import-album="${escapeHTML(album.id)}" data-import-album-cover="${escapeHTML(album.cover || "")}" data-import-album-url="${escapeHTML(album.url || "")}" data-import-album-name="${escapeHTML(album.name)}">
        <span class="import-playlist-cover"${album.cover ? ` style="background-image:url('${escapeHTML(album.cover)}')"` : ""}>${album.cover ? "" : "♫"}</span>
        <span class="import-playlist-copy"><strong>${escapeHTML(album.name)}</strong><small>${Number(album.track_count || 0)} songs · Album</small></span>
        <span class="import-playlist-action">Import ↗</span>
      </button>`).join("")
    : `<p class="import-empty">No saved albums were found on this account.</p>`;
}

function saveImportedPlaylist({ provider, sourceId, name, cover, url, tracks }) {
  const existingIndex = state.playlists.findIndex((playlist) => playlist.provider === provider && playlist.sourceId === sourceId);
  const previous = existingIndex >= 0 ? state.playlists[existingIndex] : null;
  const imported = {
    ...(previous || {}),
    id: previous?.id || crypto.randomUUID(),
    name,
    cover: cover || previous?.cover || "",
    tracks,
    provider,
    sourceId,
    sourceUrl: url || "",
  };
  if (existingIndex >= 0) state.playlists[existingIndex] = imported;
  else state.playlists.push(imported);
  if (!saveStored("afterhours-playlists", state.playlists)) {
    if (existingIndex >= 0) state.playlists[existingIndex] = previous;
    else state.playlists.pop();
    return false;
  }
  render();
  return true;
}

async function loadSpotifyPlaylists() {
  const status = document.querySelector("#spotify-import-status");
  const connectButton = document.querySelector("#import-spotify-connect");
  status.textContent = "Loading playlists from Spotify...";
  try {
    const data = await spotifyRequest("/api/spotify/playlists");
    renderImportedPlaylists("spotify", data.playlists || []);
    status.textContent = `${data.playlists.length} Spotify playlist${data.playlists.length === 1 ? "" : "s"} found. Select one to import.`;
    connectButton.dataset.reauthorize = "false";
    connectButton.textContent = "Refresh playlists";
  } catch (error) {
    status.textContent = error.message;
    if (error.status === 401 || error.status === 403) {
      status.textContent += " Reconnect Spotify to grant playlist and Liked Songs access.";
      connectButton.dataset.reauthorize = "true";
      connectButton.textContent = "Grant Spotify access";
    }
  }
}

async function loadSpotifyAlbums() {
  const status = document.querySelector("#spotify-album-status");
  const connectButton = document.querySelector("#import-spotify-connect");
  status.textContent = "Loading saved albums from Spotify...";
  try {
    const data = await spotifyRequest("/api/spotify/albums");
    const albums = data.albums || [];
    renderImportedAlbums(albums);
    status.textContent = `${albums.length} saved album${albums.length === 1 ? "" : "s"} found. Select one to import.`;
    connectButton.dataset.reauthorize = "false";
    connectButton.textContent = "Refresh Spotify";
  } catch (error) {
    status.textContent = error.message;
    if (error.status === 401 || error.status === 403) {
      status.textContent += " Reconnect Spotify to grant access to your saved albums.";
      connectButton.dataset.reauthorize = "true";
      connectButton.textContent = "Grant Spotify access";
    }
  }
}

async function importAllSpotifyMusic() {
  const status = document.querySelector("#spotify-import-status");
  const button = document.querySelector("#import-all-spotify");
  const connectButton = document.querySelector("#import-spotify-connect");
  if (!state.spotifyConfigured) {
    status.textContent = "Spotify is not configured on this theleakpage server yet.";
    return;
  }
  if (!state.spotifyConnected) {
    try {
      localStorage.setItem("afterhours-import-after-spotify", JSON.stringify("all"));
      location.assign("/login");
    } catch (error) {
      console.error("Could not remember Spotify import intent.", error);
      status.textContent = "Could not start Spotify sign-in. Check browser storage settings.";
    }
    return;
  }

  button.disabled = true;
  status.textContent = "Loading your Spotify playlists, saved albums, and Liked Songs...";
  try {
    const [playlistData, albumData, savedData] = await Promise.all([
      spotifyRequest("/api/spotify/playlists"),
      spotifyRequest("/api/spotify/albums"),
      spotifyRequest("/api/spotify/saved-tracks"),
    ]);
    const playlists = playlistData.playlists || [];
    const albums = albumData.albums || [];
    const savedTracks = savedData.tracks || [];
    if (!saveImportedPlaylist({
      provider: "spotify",
      sourceId: "saved-tracks",
      name: "Liked Songs",
      cover: "",
      url: "https://open.spotify.com/collection/tracks",
      tracks: savedTracks,
    })) {
      status.textContent = "Could not save Liked Songs in this browser. Check available browser storage.";
      return;
    }

    let importedPlaylists = 0;
    let importedAlbums = 0;
    let importedTracks = savedTracks.length;
    const failedPlaylists = [];
    const failedAlbums = [];
    for (const playlist of playlists) {
      status.textContent = `Importing “${playlist.name}”...`;
      try {
        const data = await spotifyRequest(`/api/spotify/playlist?id=${encodeURIComponent(playlist.id)}`);
        const saved = saveImportedPlaylist({
          provider: "spotify",
          sourceId: playlist.id,
          name: playlist.name,
          cover: playlist.cover || "",
          url: playlist.url || "",
          tracks: data.tracks,
        });
        if (!saved) {
          failedPlaylists.push(playlist.name);
          continue;
        }
        importedPlaylists += 1;
        importedTracks += data.tracks.length;
        if (data.truncated) failedPlaylists.push(`${playlist.name} (over 100,000 tracks)`);
      } catch (error) {
        if (error.status === 401 || error.status === 403) throw error;
        failedPlaylists.push(playlist.name);
      }
    }
    for (const album of albums) {
      status.textContent = `Importing album “${album.name}”...`;
      try {
        const data = await spotifyRequest(`/api/spotify/album?id=${encodeURIComponent(album.id)}`);
        const saved = saveImportedPlaylist({
          provider: "spotify",
          sourceId: `album:${album.id}`,
          name: album.name,
          cover: album.cover || "",
          url: album.url || "",
          tracks: data.tracks,
        });
        if (!saved) {
          failedAlbums.push(album.name);
          continue;
        }
        importedAlbums += 1;
        importedTracks += data.tracks.length;
        if (data.truncated) failedAlbums.push(`${album.name} (album track list was truncated)`);
      } catch (error) {
        if (error.status === 401 || error.status === 403) throw error;
        failedAlbums.push(album.name);
      }
    }
    const failures = [...failedPlaylists, ...failedAlbums];
    status.textContent = `Imported Liked Songs, ${importedPlaylists} of ${playlists.length} playlists, and ${importedAlbums} of ${albums.length} saved albums (${importedTracks} tracks).${failures.length ? ` Could not fully import: ${failures.join(", ")}.` : ""}`;
    connectButton.dataset.reauthorize = "false";
    connectButton.textContent = "Refresh Spotify";
    showToast(`Imported ${importedPlaylists} playlists, ${importedAlbums} albums, and Liked Songs.`);
  } catch (error) {
    status.textContent = error.message;
    if (error.status === 401 || error.status === 403) {
      status.textContent += " Reconnect Spotify and approve access to playlists, saved albums, and Liked Songs.";
      connectButton.dataset.reauthorize = "true";
      connectButton.textContent = "Grant Spotify access";
      try {
        localStorage.setItem("afterhours-import-after-spotify", JSON.stringify("all"));
      } catch (storageError) {
        console.error("Could not remember the Spotify import after reauthorization.", storageError);
        status.textContent += " After reconnecting, choose Import all Spotify music again.";
      }
    }
  } finally {
    button.disabled = false;
  }
}

async function importSpotifyPlaylist(sourceId, button) {
  button.disabled = true;
  button.querySelector(".import-playlist-action").textContent = "Importing…";
  const status = document.querySelector("#spotify-import-status");
  try {
    const data = await spotifyRequest(`/api/spotify/playlist?id=${encodeURIComponent(sourceId)}`);
    const source = button.closest(".import-playlist-option");
    const name = source.querySelector(".import-playlist-copy strong").textContent;
    if (!saveImportedPlaylist({
      provider: "spotify",
      sourceId,
      name,
      cover: source.dataset.importCover || "",
      url: source.dataset.importUrl || "",
      tracks: data.tracks,
    })) {
      button.disabled = false;
      button.querySelector(".import-playlist-action").textContent = "Try again ↗";
      return;
    }
    status.textContent = `Imported ${data.tracks.length} tracks from “${name}”.${data.truncated ? " Only the first 100,000 tracks were imported." : ""}`;
    button.querySelector(".import-playlist-action").textContent = "Imported ✓";
    showToast(`Imported “${name}” from Spotify.`);
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
    button.querySelector(".import-playlist-action").textContent = "Try again ↗";
  }
}

async function importSpotifyAlbum(sourceId, button) {
  button.disabled = true;
  button.querySelector(".import-playlist-action").textContent = "Importing…";
  const status = document.querySelector("#spotify-album-status");
  const source = button.closest(".import-playlist-option");
  const name = source.dataset.importAlbumName;
  try {
    const data = await spotifyRequest(`/api/spotify/album?id=${encodeURIComponent(sourceId)}`);
    if (!saveImportedPlaylist({
      provider: "spotify",
      sourceId: `album:${sourceId}`,
      name,
      cover: source.dataset.importAlbumCover || "",
      url: source.dataset.importAlbumUrl || "",
      tracks: data.tracks,
    })) {
      button.disabled = false;
      button.querySelector(".import-playlist-action").textContent = "Try again ↗";
      return;
    }
    status.textContent = `Imported ${data.tracks.length} tracks from “${name}”.${data.truncated ? " The track list was truncated." : ""}`;
    button.querySelector(".import-playlist-action").textContent = "Imported ✓";
    showToast(`Imported “${name}” from Spotify.`);
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
    button.querySelector(".import-playlist-action").textContent = "Try again ↗";
  }
}

async function getAppleMusicInstance() {
  if (state.appleMusicInstance) return state.appleMusicInstance;
  if (!state.appleMusicConfigured) {
    throw new Error("Apple Music import is not set up by this site's owner yet.");
  }
  if (!window.MusicKit) throw new Error("Apple Music could not load. Check your internet connection and refresh.");
  const { developerToken } = await spotifyRequest("/api/apple-music-token");
  await window.MusicKit.configure({
    developerToken,
    app: { name: "theleakpage", build: "1.0.0" },
  });
  state.appleMusicInstance = window.MusicKit.getInstance();
  return state.appleMusicInstance;
}

function updateAccountUI(user) {
  const title = document.querySelector("#account-title");
  const status = document.querySelector("#account-status");
  const signOut = document.querySelector("#account-sign-out");
  const googleButton = document.querySelector("#google-sign-in");
  const appleButton = document.querySelector("#apple-sign-in");
  if (user) {
    const label = user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Signed in";
    title.textContent = `Hi, ${label}`;
    status.textContent = `Signed in${user.email ? ` as ${user.email}` : ""}. Your playlists still live in this browser.`;
    googleButton.hidden = true;
    appleButton.hidden = true;
    signOut.hidden = false;
    document.querySelector("#account-login-button").textContent = "Account";
    return;
  }
  title.textContent = "Sign in";
  status.textContent = state.supabaseConfigured
    ? "Choose a provider to create or access your theleakpage account."
    : "Google and Apple sign-in are not configured on this site yet.";
  googleButton.hidden = false;
  appleButton.hidden = false;
  googleButton.disabled = !state.supabaseConfigured;
  appleButton.disabled = !state.supabaseConfigured;
  signOut.hidden = true;
  document.querySelector("#account-login-button").textContent = "Sign in";
}

async function initializeAccountSignIn(config) {
  state.supabaseConfigured = config.supabaseConfigured;
  const help = document.querySelector(".account-setup-help");
  help.hidden = state.supabaseConfigured;
  help.open = !state.supabaseConfigured;
  if (!state.supabaseConfigured) {
    updateAccountUI(null);
    return;
  }
  if (!window.supabase?.createClient) {
    updateAccountUI(null);
    document.querySelector("#google-sign-in").disabled = true;
    document.querySelector("#apple-sign-in").disabled = true;
    document.querySelector("#account-status").textContent = "Sign-in service failed to load. Refresh and try again.";
    return;
  }
  state.supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const { data, error } = await state.supabaseClient.auth.getSession();
  if (error) throw new Error(`Could not check sign-in status: ${error.message}`);
  updateAccountUI(data.session?.user || null);
  const { data: subscription } = state.supabaseClient.auth.onAuthStateChange((_event, session) => {
    updateAccountUI(session?.user || null);
  });
  state.authSubscription = subscription.subscription;
}

async function signInWithProvider(provider) {
  if (!state.supabaseConfigured || !state.supabaseClient) {
    document.querySelector("#account-status").textContent = "Sign-in is not configured yet. Follow the setup steps below.";
    return;
  }
  const status = document.querySelector("#account-status");
  status.textContent = `Opening ${provider === "google" ? "Google" : "Apple"} sign-in…`;
  try {
    const { error } = await state.supabaseClient.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    if (error) throw error;
  } catch (error) {
    console.error(`Could not start ${provider} sign-in.`, error);
    status.textContent = `Could not start sign-in: ${error.message}`;
  }
}

async function signOutAccount() {
  if (!state.supabaseClient) return;
  const status = document.querySelector("#account-status");
  status.textContent = "Signing out…";
  try {
    const { error } = await state.supabaseClient.auth.signOut();
    if (error) throw error;
    updateAccountUI(null);
  } catch (error) {
    console.error("Could not sign out of theleakpage account.", error);
    status.textContent = `Could not sign out: ${error.message}`;
  }
}

async function appleMusicCollection(music, path) {
  const items = [];
  let next = path;
  while (next && items.length < 1000) {
    const page = await music.api.music(next);
    const pageItems = page?.data || page?.results?.data || [];
    items.push(...pageItems);
    next = page?.next || null;
  }
  return items.slice(0, 1000);
}

async function loadApplePlaylists() {
  const status = document.querySelector("#apple-import-status");
  const button = document.querySelector("#import-apple-connect");
  button.disabled = true;
  status.textContent = "Connecting to Apple Music...";
  try {
    const music = await getAppleMusicInstance();
    if (!music.isAuthorized) await music.authorize();
    const playlists = await appleMusicCollection(music, "/v1/me/library/playlists?limit=100");
    state.applePlaylists = playlists.map((playlist) => ({
      id: playlist.id,
      name: playlist.attributes?.name || "Apple Music playlist",
      cover: playlist.attributes?.artwork?.url
        ?.replace("{w}", "300").replace("{h}", "300").replace("{f}", "jpg") || "",
      track_count: playlist.attributes?.trackCount || 0,
      url: playlist.attributes?.url || "",
    }));
    renderImportedPlaylists("apple", state.applePlaylists);
    status.textContent = `${state.applePlaylists.length} Apple Music playlist${state.applePlaylists.length === 1 ? "" : "s"} found. Select one to import.`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function importApplePlaylist(sourceId, button) {
  button.disabled = true;
  button.querySelector(".import-playlist-action").textContent = "Importing…";
  const status = document.querySelector("#apple-import-status");
  try {
    const music = await getAppleMusicInstance();
    const source = state.applePlaylists.find((playlist) => playlist.id === sourceId);
    if (!source) throw new Error("That Apple Music playlist is no longer available. Load playlists again.");
    const items = await appleMusicCollection(music, `/v1/me/library/playlists/${encodeURIComponent(sourceId)}/tracks?limit=100`);
    const tracks = items.map((item) => {
      const attributes = item.attributes || {};
      return {
        name: `apple:${item.id}`,
        title: attributes.name || "Unknown track",
        artist: attributes.artistName || "",
        album: attributes.albumName || "",
        duration: Number(attributes.durationInMillis || 0) / 1000,
        artwork: attributes.artwork?.url
          ?.replace("{w}", "300").replace("{h}", "300").replace("{f}", "jpg") || "",
        provider: "apple",
        url: attributes.url || source.url,
      };
    });
    if (!saveImportedPlaylist({
      provider: "apple",
      sourceId,
      name: source.name,
      cover: source.cover,
      url: source.url,
      tracks,
    })) {
      button.disabled = false;
      button.querySelector(".import-playlist-action").textContent = "Try again ↗";
      return;
    }
    status.textContent = `Imported ${tracks.length} tracks from “${source.name}”.`;
    button.querySelector(".import-playlist-action").textContent = "Imported ✓";
    showToast(`Imported “${source.name}” from Apple Music.`);
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
    button.querySelector(".import-playlist-action").textContent = "Try again ↗";
  }
}

function renderPlayer() {
  if (state.playbackSource === "spotify" && state.spotifyTrack) {
    const track = state.spotifyTrack;
    document.querySelector("#current-title").textContent = track.title;
    document.querySelector("#current-subtitle").textContent = `${track.artists.join(", ")} · ${track.album}`;
    const cover = document.querySelector("#current-cover");
    cover.innerHTML = track.artwork ? `<img src="${escapeHTML(track.artwork)}" alt="" loading="lazy">` : "<span>✳</span>";
    document.querySelector("#like-current").classList.remove("liked");
    document.querySelector("#download-current").disabled = true;
    const playButton = document.querySelector("#toggle-play");
    playButton.textContent = state.spotifyPlayerState?.paused === false ? "Ⅱ" : "▶";
    playButton.title = state.spotifyPlayerState?.paused === false ? "Pause" : "Play";
    document.querySelector("#elapsed-time").textContent = formatTime(state.spotifyPositionMs / 1000);
    document.querySelector("#total-time").textContent = formatTime(track.duration_ms / 1000);
    document.querySelector("#seek-bar").value = track.duration_ms
      ? Math.round(state.spotifyPositionMs / track.duration_ms * 1000)
      : 0;
    renderExpandedPlayer();
    renderLyricsControls();
    return;
  }
  const track = state.tracks.find((item) => item.name === state.currentId);
  const title = document.querySelector("#current-title");
  const subtitle = document.querySelector("#current-subtitle");
  const play = document.querySelector("#toggle-play");
  if (!track) {
    title.textContent = "Pick a track";
    subtitle.textContent = "Your collection is waiting";
    play.textContent = "▶";
    play.title = "Play";
    document.querySelector("#download-current").disabled = true;
    document.querySelector("#like-current").classList.remove("liked");
    renderExpandedPlayer();
    renderLyricsControls();
    return;
  }
  title.textContent = titleOf(track);
  subtitle.textContent = [getDisplayArtist(track), albumOf(track)].filter(Boolean).join(" · ");
  const currentCover = document.querySelector("#current-cover");
  currentCover.style.background = coverStyles[coverIndex(track)];
  currentCover.innerHTML = coverURL(track) ? `<img src="${escapeHTML(coverURL(track))}" alt="" loading="lazy">` : "<span>✳</span>";
  document.querySelector("#like-current").classList.toggle("liked", state.liked.has(track.name));
  const playing = !audioA.paused && audioA.currentSrc;
  play.textContent = playing ? "Ⅱ" : "▶";
  play.title = playing ? "Pause" : "Play";
  document.querySelector("#download-current").disabled = false;
  document.querySelector("#elapsed-time").textContent = formatTime(audioA.currentTime);
  document.querySelector("#total-time").textContent = formatTime(track.duration || audioA.duration);
  renderExpandedPlayer();
  renderLyricsControls();
}

function renderLyricsControls() {
  const track = playingTrack();
  const duration = state.playbackSource === "spotify"
    ? (track?.duration_ms || 0) / 1000
    : track?.duration || audioA.duration || 0;
  const position = state.playbackSource === "spotify" ? state.spotifyPositionMs / 1000 : audioA.currentTime;
  const playing = state.playbackSource === "spotify"
    ? state.spotifyPlayerState?.paused === false
    : Boolean(track && !audioA.paused && audioA.currentSrc);
  document.querySelector("#lyrics-elapsed").textContent = formatTime(position);
  document.querySelector("#lyrics-duration").textContent = formatTime(duration);
  document.querySelector("#lyrics-seek").value = duration ? Math.round(position / duration * 1000) : 0;
  const play = document.querySelector("#lyrics-play");
  play.textContent = playing ? "Ⅱ" : "▶";
  play.setAttribute("aria-label", playing ? "Pause" : "Play");
}

function upcomingTracks() {
  const tracks = activeTracks();
  if (state.playbackSource === "spotify" && state.spotifyTrack && state.spotifyTracks.length) {
    const spotifyTracks = state.spotifyTracks;
    const currentIndex = spotifyTracks.findIndex((track) => track.id === state.spotifyTrack.id);
    return spotifyTracks.slice(currentIndex + 1).map((track) => ({
      ...track,
      name: `spotify:${track.id}`,
      artist: track.artists.join(", "),
      duration: track.duration_ms / 1000,
      spotify: true,
    })).slice(0, 8);
  }
  const currentIndex = tracks.findIndex((track) => track.name === state.currentId);
  const start = currentIndex >= 0 ? currentIndex + 1 : 0;
  return [...tracks.slice(start), ...tracks.slice(0, start)].slice(0, 8);
}

function renderExpandedPlayer(renderQueue = false) {
  const track = playingTrack();
  const image = document.querySelector("#expanded-cover");
  const backdrop = document.querySelector("#expanded-backdrop");
  const placeholder = document.querySelector("#expanded-cover-placeholder");
  const artwork = track ? (track.spotify ? track.artwork : coverURL(track)) : "";
  document.querySelector("#expanded-title").textContent = track ? titleOf(track) : "Pick a track";
  document.querySelector("#expanded-subtitle").textContent = track
    ? [artistOf(track) || "Artist not tagged", albumOf(track)].filter(Boolean).join(" · ")
    : "Your collection is waiting";
  if (image.getAttribute("src") !== (artwork || null)) {
    if (artwork) image.src = artwork;
    else image.removeAttribute("src");
  }
  image.hidden = !artwork;
  if (backdrop.getAttribute("src") !== (artwork || null)) {
    if (artwork) backdrop.src = artwork;
    else backdrop.removeAttribute("src");
  }
  backdrop.hidden = !artwork;
  placeholder.hidden = Boolean(artwork);
  const duration = track?.duration || 0;
  const position = state.playbackSource === "spotify" ? state.spotifyPositionMs / 1000 : audioA.currentTime;
  document.querySelector("#expanded-elapsed").textContent = formatTime(position);
  document.querySelector("#expanded-duration").textContent = formatTime(duration);
  document.querySelector("#expanded-seek").value = duration ? Math.round(position / duration * 1000) : 0;
  const isPlaying = state.playbackSource === "spotify"
    ? state.spotifyPlayerState?.paused === false
    : Boolean(track && !audioA.paused && audioA.currentSrc);
  const play = document.querySelector("#expanded-toggle-play");
  play.textContent = isPlaying ? "Ⅱ" : "▶";
  play.title = isPlaying ? "Pause" : "Play";
  play.setAttribute("aria-label", isPlaying ? "Pause" : "Play");
  const like = document.querySelector("#expanded-like");
  const isLiked = Boolean(track && !track.spotify && state.liked.has(track.name));
  like.textContent = isLiked ? "♥" : "♡";
  like.classList.toggle("liked", isLiked);
  like.disabled = !track || track.spotify;
  if (renderQueue) renderExpandedQueue();
}

function renderExpandedQueue() {
  const tracks = upcomingTracks();
  document.querySelector("#expanded-queue-count").textContent = `${tracks.length} UP NEXT`;
  document.querySelector("#expanded-queue-list").innerHTML = tracks.length
    ? tracks.map((track) => {
      const artwork = track.spotify ? track.artwork : coverURL(track);
      const cover = artwork
        ? `<img src="${escapeHTML(artwork)}" alt="" loading="lazy">`
        : `<span>${escapeHTML(titleOf(track).slice(0, 1).toUpperCase())}</span>`;
      return `<button class="expanded-queue-item" type="button" data-preview-track="${escapeHTML(track.name)}" data-spotify="${track.spotify ? "true" : "false"}"><span class="expanded-queue-cover">${cover}</span><span class="expanded-queue-copy"><strong>${escapeHTML(titleOf(track))}</strong><small>${escapeHTML(artistOf(track) || "Artist not tagged")}</small></span><span class="expanded-queue-play">▶</span></button>`;
    }).join("")
    : `<div class="queue-empty"><span>♪</span><strong>Nothing queued just yet</strong><small>Pick something from your library to keep the music going.</small></div>`;
}

function openNowPlaying() {
  const dialog = document.querySelector("#now-playing-dialog");
  state.lastExpandedAutoScrolledLyric = null;
  renderPlayer();
  renderExpandedQueue();
  if (!dialog.open) dialog.showModal();
}

function renderDeckBOptions() {
  const select = document.querySelector("#deck-b-select");
  const prior = select.value || state.deckBId || "";
  select.innerHTML = `<option value="">Select a track...</option>${state.tracks.map((track) => `<option value="${escapeHTML(track.name)}">${escapeHTML(titleOf(track))}</option>`).join("")}`;
  if (state.tracks.some((track) => track.name === prior)) select.value = prior;
  state.deckBId = select.value || null;
  document.querySelector("#deck-b-title").textContent = state.deckBId ? titleOf(state.tracks.find((track) => track.name === state.deckBId)) : "Choose a track";
}

function renderLyricsTrackOptions() {
  const select = document.querySelector("#lyrics-track-select");
  const previous = state.lyricsTargetId || currentTrackKey() || "";
  const spotifyTracks = [...state.spotifyTracks];
  if (state.spotifyTrack && !spotifyTracks.some((track) => track.id === state.spotifyTrack.id)) spotifyTracks.push(state.spotifyTrack);
  select.innerHTML = `<option value="">Choose a song...</option>${state.tracks.map((track) => `<option value="${escapeHTML(track.name)}">${escapeHTML(titleOf(track))} · ${escapeHTML(artistOf(track) || "Unknown artist")}</option>`).join("")}${spotifyTracks.map((track) => `<option value="spotify:${escapeHTML(track.id)}">${escapeHTML(track.title)} · ${escapeHTML(track.artists.join(", "))} (Spotify)</option>`).join("")}`;
  if (state.tracks.some((track) => track.name === previous) || spotifyTracks.some((track) => `spotify:${track.id}` === previous)) select.value = previous;
}

function openTrack(track, autoplay = true) {
  if (!track) return;
  if (state.autoMixPlanning || state.autoMixTimer || state.autoMixAnimation) cancelAutoMix("AutoMix stopped because the track changed.");
  if (track.provider === "spotify") {
    const spotifyTrack = spotifyTrackForPlayback(track);
    if (spotifyTrack) void playSpotifyTrack(spotifyTrack);
    return;
  }
  if (state.playbackSource === "spotify") state.spotifyPlayer?.pause().catch(() => {});
  state.playbackSource = "local";
  state.spotifyTrack = null;
  stopSpotifyPolling();
  state.currentId = track.name;
  if (audioA.src !== new URL(audioURL(track), location.href).href) {
    audioA.src = audioURL(track);
    audioA.load();
  }
  state.recent = [track.name, ...state.recent.filter((name) => name !== track.name)].slice(0, 30);
  saveStored("afterhours-recent", state.recent);
  render();
  if (autoplay) playAudio(audioA);
  if (dialogs.lyrics.open) void loadLyrics(track);
}

function spotifyTrackForPlayback(track) {
  const id = track.name?.startsWith("spotify:") ? track.name.slice("spotify:".length) : "";
  if (!id) {
    showToast("This imported Spotify track is missing its Spotify ID. Reimport the playlist and try again.");
    return null;
  }
  return {
    id,
    uri: `spotify:track:${id}`,
    title: titleOf(track),
    artists: track.artist ? track.artist.split(", ") : [],
    album: albumOf(track),
    artwork: track.artwork || "",
    duration_ms: Math.round((track.duration || 0) * 1000),
  };
}

async function playAudio(audio) {
  try {
    await setupAudioGraph();
    await audio.play();
  } catch (error) {
    console.error("Audio playback failed.", error);
    showToast("Could not play that audio file.");
  }
}

async function setupAudioGraph() {
  if (!state.audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      state.audioContext = false;
      return;
    }
    const context = new AudioContextClass();
    const master = context.createGain();
    master.gain.value = Number(document.querySelector("#volume-control").value) / 100;
    master.connect(context.destination);
    state.audioContext = context;
    state.masterGain = master;
    state.decks.a = createDeckGraph(audioA, master);
    state.decks.b = createDeckGraph(audioB, master);
    updateCrossfader();
  }
  if (state.audioContext && state.audioContext.state === "suspended") await state.audioContext.resume();
}

function createDeckGraph(audio, destination) {
  const context = state.audioContext;
  const source = context.createMediaElementSource(audio);
  const low = context.createBiquadFilter();
  low.type = "lowshelf";
  low.frequency.value = 320;
  const mid = context.createBiquadFilter();
  mid.type = "peaking";
  mid.frequency.value = 1000;
  mid.Q.value = 0.8;
  const high = context.createBiquadFilter();
  high.type = "highshelf";
  high.frequency.value = 8000;
  const gain = context.createGain();
  source.connect(low).connect(mid).connect(high).connect(gain).connect(destination);
  audio.volume = 1;
  return { low, mid, high, gain };
}

function updateCrossfader() {
  if (!state.audioContext || !state.decks.a) return;
  const position = Number(document.querySelector("#crossfader").value) / 100;
  if (!state.deckBId) {
    state.decks.a.gain.gain.setTargetAtTime(1, state.audioContext.currentTime, 0.025);
    state.decks.b.gain.gain.setTargetAtTime(0, state.audioContext.currentTime, 0.025);
    return;
  }
  state.decks.a.gain.gain.setTargetAtTime(Math.cos(position * Math.PI / 2), state.audioContext.currentTime, 0.025);
  state.decks.b.gain.gain.setTargetAtTime(Math.sin(position * Math.PI / 2), state.audioContext.currentTime, 0.025);
}

function analyzeRhythm(buffer) {
  const frameSeconds = 0.02;
  const framesPerSecond = 1 / frameSeconds;
  const frameCount = Math.floor(buffer.duration * framesPerSecond);
  const channelCount = buffer.numberOfChannels;
  const channels = Array.from({ length: channelCount }, (_, index) => buffer.getChannelData(index));
  const samplesPerFrame = Math.max(1, Math.floor(buffer.sampleRate * frameSeconds));
  const energy = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame += 1) {
    const start = frame * samplesPerFrame;
    const end = Math.min(start + samplesPerFrame, channels[0].length);
    let sum = 0;
    let count = 0;
    for (const channel of channels) {
      for (let sample = start; sample < end; sample += 1) {
        sum += channel[sample] * channel[sample];
        count += 1;
      }
    }
    energy[frame] = count ? Math.sqrt(sum / count) : 0;
  }

  const onset = new Float32Array(frameCount);
  let onsetMean = 0;
  for (let frame = 1; frame < frameCount; frame += 1) {
    onset[frame] = Math.max(0, energy[frame] - energy[frame - 1]);
    onsetMean += onset[frame];
  }
  onsetMean /= Math.max(1, frameCount - 1);
  if (!onsetMean) throw new Error("This track does not have enough rhythmic detail to analyze.");
  for (let frame = 1; frame < frameCount; frame += 1) onset[frame] /= onsetMean;

  const minLag = Math.max(1, Math.floor(framesPerSecond * 60 / 180));
  const maxLag = Math.min(Math.floor(framesPerSecond * 60 / 65), Math.floor(frameCount / 2));
  let bestLag = 0;
  let bestCorrelation = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let correlation = 0;
    let power = 0;
    for (let frame = lag; frame < frameCount; frame += 1) {
      correlation += onset[frame] * onset[frame - lag];
      power += onset[frame] * onset[frame];
    }
    correlation /= Math.max(power, 1);
    if (correlation > bestCorrelation) {
      bestCorrelation = correlation;
      bestLag = lag;
    }
  }
  if (!bestLag) throw new Error("Could not find a steady beat in this track.");

  const beatFrames = bestLag;
  let beatPhase = 0;
  let phaseStrength = -1;
  for (let phase = 0; phase < beatFrames; phase += 1) {
    let strength = 0;
    for (let frame = phase; frame < frameCount; frame += beatFrames) strength += onset[frame];
    if (strength > phaseStrength) {
      phaseStrength = strength;
      beatPhase = phase;
    }
  }
  const pattern = new Float32Array(16);
  const patternCounts = new Uint32Array(16);
  const barFrames = beatFrames * 4;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const step = Math.floor((frame % barFrames) * 16 / barFrames);
    pattern[step] += onset[frame];
    patternCounts[step] += 1;
  }
  for (let step = 0; step < pattern.length; step += 1) {
    pattern[step] /= Math.max(1, patternCounts[step]);
  }
  const segmentPattern = (startSeconds, endSeconds) => {
    const start = Math.max(0, Math.floor(startSeconds * framesPerSecond));
    const end = Math.min(frameCount, Math.floor(endSeconds * framesPerSecond));
    const result = new Float32Array(16);
    const counts = new Uint32Array(16);
    for (let frame = start; frame < end; frame += 1) {
      const step = Math.floor((frame - start) * 16 / Math.max(1, end - start));
      result[Math.min(15, step)] += onset[frame];
      counts[Math.min(15, step)] += 1;
    }
    for (let step = 0; step < result.length; step += 1) result[step] /= Math.max(1, counts[step]);
    return result;
  };
  const phaseForRange = (startSeconds, endSeconds) => {
    const start = Math.max(0, Math.floor(startSeconds * framesPerSecond));
    const end = Math.min(frameCount, Math.floor(endSeconds * framesPerSecond));
    const phaseStrengths = new Float32Array(beatFrames);
    for (let frame = start; frame < end; frame += 1) phaseStrengths[frame % beatFrames] += onset[frame];
    let strongestPhase = 0;
    for (let phase = 1; phase < phaseStrengths.length; phase += 1) {
      if (phaseStrengths[phase] > phaseStrengths[strongestPhase]) strongestPhase = phase;
    }
    return strongestPhase / framesPerSecond;
  };
  const segmentLength = Math.min(24, buffer.duration / 2);
  const introEnd = Math.min(buffer.duration, segmentLength);
  const outroStart = Math.max(0, buffer.duration - segmentLength);
  const averageEnergy = (startSeconds, endSeconds) => {
    const start = Math.max(0, Math.floor(startSeconds * framesPerSecond));
    const end = Math.min(frameCount, Math.floor(endSeconds * framesPerSecond));
    let total = 0;
    for (let frame = start; frame < end; frame += 1) total += energy[frame];
    return total / Math.max(1, end - start);
  };
  return {
    bpm: framesPerSecond * 60 / beatFrames,
    beatSeconds: beatFrames / framesPerSecond,
    beatPhaseSeconds: beatPhase / framesPerSecond,
    duration: buffer.duration,
    pattern,
    introPattern: segmentPattern(0, introEnd),
    outroPattern: segmentPattern(outroStart, buffer.duration),
    introBeatPhaseSeconds: phaseForRange(0, introEnd),
    outroBeatPhaseSeconds: phaseForRange(outroStart, buffer.duration),
    introEnergy: averageEnergy(0, introEnd),
    outroEnergy: averageEnergy(outroStart, buffer.duration),
  };
}

async function analyzeTrack(track) {
  if (state.rhythmCache.has(track.name)) return state.rhythmCache.get(track.name);
  const response = await fetch(audioURL(track));
  if (!response.ok) throw new Error(`Could not read ${titleOf(track)} for analysis (${response.status}).`);
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > 50 * 1024 * 1024) {
    throw new Error(`${titleOf(track)} is over 50 MB; choose a smaller local file for AutoMix.`);
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 50 * 1024 * 1024) {
    throw new Error(`${titleOf(track)} is over 50 MB; choose a smaller local file for AutoMix.`);
  }
  const audioContext = state.audioContext;
  if (!audioContext) throw new Error("Audio analysis is unavailable in this browser.");
  const features = analyzeRhythm(await audioContext.decodeAudioData(bytes));
  state.rhythmCache.set(track.name, features);
  return features;
}

function patternMatchScore(first, second) {
  const firstPattern = first instanceof Float32Array ? first : first.pattern;
  const secondPattern = second instanceof Float32Array ? second : second.pattern;
  let best = -1;
  for (let shift = 0; shift < 16; shift += 1) {
    let dot = 0;
    let firstPower = 0;
    let secondPower = 0;
    for (let index = 0; index < 16; index += 1) {
      const left = firstPattern[index];
      const right = secondPattern[(index + shift) % 16];
      dot += left * right;
      firstPower += left * left;
      secondPower += right * right;
    }
    best = Math.max(best, dot / Math.sqrt(Math.max(firstPower * secondPower, 1e-9)));
  }
  return Math.max(0, Math.min(1, best));
}

function nextBeatAtOrAfter(seconds, beatSeconds, beatPhaseSeconds) {
  const normalizedPhase = ((beatPhaseSeconds % beatSeconds) + beatSeconds) % beatSeconds;
  const firstBeat = normalizedPhase < 1e-6 ? 0 : normalizedPhase;
  if (seconds <= firstBeat) return firstBeat;
  return firstBeat + Math.ceil((seconds - firstBeat) / beatSeconds) * beatSeconds;
}

function cancelAutoMix(message = "AutoMix cancelled.") {
  const wasFading = Boolean(state.autoMixAnimation);
  state.autoMixGeneration = (state.autoMixGeneration || 0) + 1;
  state.autoMixPlanning = false;
  if (state.autoMixTimer) clearTimeout(state.autoMixTimer);
  if (state.autoMixAnimation) cancelAnimationFrame(state.autoMixAnimation);
  state.autoMixTimer = null;
  state.autoMixAnimation = null;
  if (wasFading) {
    audioB.pause();
    audioB.playbackRate = 1;
    document.querySelector("#crossfader").value = "0";
    updateCrossfader();
    document.querySelector("#deck-b-play").innerHTML = "▶ &nbsp; Play deck B";
    document.querySelector("#deck-b-status").textContent = "STANDBY";
  }
  renderAutoMixButton();
  document.querySelector("#automix-status").textContent = message;
}

function renderAutoMixButton() {
  const button = document.querySelector("#automix-button");
  button.setAttribute("aria-pressed", String(state.autoMixEnabled));
  button.textContent = state.autoMixEnabled ? "✦ AutoMix on · Stop" : "✦ AutoMix off";
}

function toggleAutoMix() {
  if (state.autoMixEnabled) {
    state.autoMixEnabled = false;
    cancelAutoMix("AutoMix is off.");
    return;
  }
  if (state.playbackSource !== "local" || !state.currentId || audioA.paused) {
    showToast("Start a local song before turning on AutoMix.");
    return;
  }
  state.autoMixEnabled = true;
  renderAutoMixButton();
  void planAutomaticMix();
}

async function planAutomaticMix() {
  if (!state.autoMixEnabled || state.autoMixPlanning || state.autoMixTimer || state.autoMixAnimation) return;
  if (Date.now() < state.autoMixRetryAt) return;
  const fromTrack = state.playbackSource === "local" ? findTrack(state.currentId) : null;
  if (!fromTrack || audioA.paused) return;
  const generation = state.autoMixGeneration || 0;
  state.autoMixPlanning = true;
  const status = document.querySelector("#automix-status");
  status.textContent = "Analyzing the outro and matching candidate intros. Audio stays on this device.";
  try {
    await setupAudioGraph();
    const first = await analyzeTrack(fromTrack);
    if (!state.autoMixEnabled || generation !== (state.autoMixGeneration || 0)) return;
    const recent = new Set(state.recent.slice(0, 8));
    const candidates = state.tracks
      .filter((track) => track.name !== fromTrack.name && (state.tracks.length < 10 || !recent.has(track.name)))
      .filter((track) => !track.size || track.size <= 50 * 1024 * 1024)
      .sort(() => Math.random() - 0.5)
      .slice(0, 10);
    let best = null;
    for (const [index, candidate] of candidates.entries()) {
      if (!state.autoMixEnabled || generation !== (state.autoMixGeneration || 0)) return;
      status.textContent = `Finding a rhythm match · analyzing ${index + 1}/${candidates.length}: ${titleOf(candidate)}.`;
      try {
        const second = await analyzeTrack(candidate);
        const tempoRatio = first.bpm / second.bpm;
        const tempoDifference = Math.abs(tempoRatio - 1);
        if (tempoDifference > 0.08) continue;
        const patternScore = patternMatchScore(first.outroPattern, second.introPattern);
        const tempoScore = Math.max(0, 1 - tempoDifference / 0.08);
        const transitionScore = Math.max(0, 1 - Math.abs(first.outroEnergy - second.introEnergy) / Math.max(first.outroEnergy, second.introEnergy, 0.0001));
        const matchScore = Math.round((tempoScore * 0.4 + patternScore * 0.45 + transitionScore * 0.15) * 100);
        if (matchScore < 50) continue;
        if (!best || matchScore > best.matchScore) best = { track: candidate, features: second, matchScore };
        if (matchScore >= 88) break;
      } catch (error) {
        console.warn(`AutoMix skipped ${titleOf(candidate)}.`, error);
      }
    }
    if (!state.autoMixEnabled || generation !== (state.autoMixGeneration || 0)) return;
    if (!best) {
      state.autoMixRetryAt = Date.now() + 20000;
      status.textContent = "No close rhythm match found yet. I’ll try again in 20 seconds.";
      return;
    }

    state.deckBId = best.track.name;
    document.querySelector("#deck-b-select").value = best.track.name;
    document.querySelector("#deck-b-title").textContent = titleOf(best.track);
    audioB.pause();
    audioB.src = audioURL(best.track);
    audioB.load();
    await new Promise((resolve, reject) => {
      if (audioB.readyState >= 1) { resolve(); return; }
      const timeout = setTimeout(() => {
        audioB.removeEventListener("loadedmetadata", onMetadata);
        audioB.removeEventListener("error", onError);
        reject(new Error(`Could not load ${titleOf(best.track)} into Deck B.`));
      }, 12000);
      const onMetadata = () => {
        clearTimeout(timeout);
        audioB.removeEventListener("error", onError);
        resolve();
      };
      const onError = () => {
        clearTimeout(timeout);
        audioB.removeEventListener("loadedmetadata", onMetadata);
        reject(new Error(`Could not load ${titleOf(best.track)} into Deck B.`));
      };
      audioB.addEventListener("loadedmetadata", onMetadata, { once: true });
      audioB.addEventListener("error", onError, { once: true });
    });
    if (!state.autoMixEnabled || generation !== (state.autoMixGeneration || 0)) return;
    const currentDuration = Number.isFinite(audioA.duration) ? audioA.duration : first.duration;
    const mixLeadSeconds = Math.min(24, Math.max(8, first.beatSeconds * 32));
    const fadeMs = Math.min(mixLeadSeconds * 1000, Math.max(0, (currentDuration - audioA.currentTime - 0.5) * 1000));
    if (fadeMs < 2500 || best.features.duration - best.features.introBeatPhaseSeconds - fadeMs / 1000 < 8) {
      state.autoMixRetryAt = Date.now() + 10000;
      status.textContent = "Found a match. Waiting for the next song to start so there’s room for a clean transition.";
      return;
    }
    const transitionAt = nextBeatAtOrAfter(
      Math.max(audioA.currentTime, currentDuration - fadeMs / 1000),
      first.beatSeconds,
      first.outroBeatPhaseSeconds,
    );
    const incomingStartSeconds = nextBeatAtOrAfter(
      0,
      best.features.beatSeconds,
      best.features.introBeatPhaseSeconds,
    );
    const waitMs = Math.max(0, (transitionAt - audioA.currentTime) * 1000);
    const report = `${Math.round(first.bpm)} → ${Math.round(best.features.bpm)} BPM · outro/intro pattern ${best.matchScore}% · next: ${titleOf(best.track)}.`;
    status.textContent = waitMs > 500
      ? `${report} Waiting for the next beat ${Math.round(mixLeadSeconds)} seconds before the end.`
      : `${report} Starting the beat-aligned crossfade.`;
    state.autoMixTimer = setTimeout(async () => {
      state.autoMixTimer = null;
      if (!state.autoMixEnabled || generation !== (state.autoMixGeneration || 0)
        || audioA.paused || state.currentId !== fromTrack.name || state.deckBId !== best.track.name) {
        state.autoMixRetryAt = 0;
        status.textContent = "Waiting for local playback to continue.";
        return;
      }
      try {
        audioB.currentTime = Math.min(incomingStartSeconds, Math.max(0, audioB.duration - 0.1));
        audioB.playbackRate = Math.max(0.92, Math.min(1.08, first.bpm / best.features.bpm));
        document.querySelector("#crossfader").value = "0";
        updateCrossfader();
        await playAudio(audioB);
        document.querySelector("#deck-b-play").innerHTML = "Ⅱ &nbsp; Pause deck B";
        document.querySelector("#deck-b-status").textContent = "PLAYING";
        const startedAt = performance.now();
        const animate = (now) => {
          if (!state.autoMixEnabled || audioA.paused || audioB.paused) {
            state.autoMixAnimation = null;
            cancelAutoMix("AutoMix paused because playback stopped.");
            return;
          }
          const progress = Math.min(1, (now - startedAt) / fadeMs);
          document.querySelector("#crossfader").value = String(Math.round(progress * 100));
          updateCrossfader();
          status.textContent = `${report} Crossfade ${Math.round(progress * 100)}%.`;
          if (progress < 1) {
            state.autoMixAnimation = requestAnimationFrame(animate);
            return;
          }
          state.autoMixAnimation = null;
          finishAutoMix(best.track);
        };
        state.autoMixAnimation = requestAnimationFrame(animate);
      } catch (error) {
        console.error("AutoMix could not start the transition.", error);
        cancelAutoMix(`AutoMix could not start: ${error.message}`);
      }
    }, waitMs);
  } catch (error) {
    console.error("AutoMix audio analysis failed.", error);
    status.textContent = `Could not analyze these tracks: ${error.message}`;
    state.autoMixRetryAt = Date.now() + 20000;
  } finally {
    state.autoMixPlanning = false;
  }
}

function finishAutoMix(track) {
  const nextPosition = audioB.currentTime;
  const audioURLForTrack = audioURL(track);
  audioA.pause();
  state.currentId = track.name;
  state.playbackSource = "local";
  state.spotifyTrack = null;
  audioA.addEventListener("loadedmetadata", () => {
    audioA.currentTime = Math.min(nextPosition, Math.max(0, audioA.duration - 0.1));
    audioB.pause();
    audioB.playbackRate = 1;
    document.querySelector("#deck-b-play").innerHTML = "▶ &nbsp; Play deck B";
    document.querySelector("#deck-b-status").textContent = "STANDBY";
    document.querySelector("#crossfader").value = "0";
    updateCrossfader();
    render();
    playAudio(audioA);
    if (dialogs.lyrics.open) loadLyrics(track);
    state.autoMixRetryAt = 0;
    renderAutoMixButton();
    document.querySelector("#automix-status").textContent = `Transition complete · now playing ${titleOf(track)}. Finding the next match.`;
  }, { once: true });
  audioA.src = audioURLForTrack;
  audioA.load();
}

function playNext(direction = 1) {
  if (state.playbackSource === "spotify" && state.spotifyPlayer) {
    const method = direction > 0 ? "nextTrack" : "previousTrack";
    state.spotifyPlayer[method]().catch((error) => showToast(`Spotify playback error: ${error.message}`));
    return;
  }
  const list = activeTracks();
  if (!list.length) return;
  let index = list.findIndex((track) => track.name === state.currentId);
  if (index < 0) index = direction > 0 ? -1 : 0;
  let nextIndex;
  if (state.shuffle && list.length > 1) {
    do { nextIndex = Math.floor(Math.random() * list.length); } while (nextIndex === index);
  } else {
    nextIndex = (index + direction + list.length) % list.length;
  }
  openTrack(list[nextIndex]);
}

function toggleLike(track) {
  if (!track) return;
  if (state.liked.has(track.name)) state.liked.delete(track.name);
  else state.liked.add(track.name);
  saveStored("afterhours-liked", [...state.liked]);
  render();
}

function createPlaylist(name, cover = "") {
  const cleaned = name.trim();
  if (!cleaned) return;
  const playlist = { id: crypto.randomUUID(), name: cleaned, tracks: [], cover };
  state.playlists.push(playlist);
  if (!saveStored("afterhours-playlists", state.playlists)) {
    state.playlists.pop();
    return;
  }
  state.view = "playlist";
  state.playlistId = playlist.id;
  render();
}

async function playlistCoverFromFile(file) {
  if (!file) return "";
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
    throw new Error("Playlist cover images must be smaller than 10 MB.");
  }
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error("The selected image has no usable dimensions.");
    const x = (image.naturalWidth - side) / 2;
    const y = (image.naturalHeight - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare this playlist cover in your browser.");
    context.drawImage(image, x, y, side, side, 0, 0, 512, 512);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(source);
  }
}

function renderPlaylistCoverDraft() {
  const preview = document.querySelector("#playlist-cover-preview");
  preview.innerHTML = state.playlistCoverDraft
    ? `<img src="${escapeHTML(state.playlistCoverDraft)}" alt="Playlist cover preview">`
    : "♫";
}

async function choosePlaylistCover(file) {
  if (!file) return;
  try {
    const cover = await playlistCoverFromFile(file);
    state.playlistCoverDraft = cover;
    renderPlaylistCoverDraft();
  } catch (error) {
    console.error("Could not load playlist cover.", error);
    showToast(error.message);
  }
}

async function updatePlaylistCover(file) {
  const playlist = state.playlists.find((item) => item.id === state.playlistId);
  if (!playlist || !file) return;
  try {
    const previousCover = playlist.cover || "";
    playlist.cover = await playlistCoverFromFile(file);
    if (!saveStored("afterhours-playlists", state.playlists)) {
      playlist.cover = previousCover;
      return;
    }
    render();
    showToast(`Cover updated for ${playlist.name}.`);
  } catch (error) {
    console.error("Could not update playlist cover.", error);
    showToast(error.message);
  }
}

function addToPlaylist(track) {
  if (!state.playlists.length) {
    showToast("Create a playlist first.");
    dialogs.createPlaylist.showModal();
    return;
  }
  state.queuedPlaylistTrack = track;
  document.querySelector("#add-track-name").textContent = titleOf(track);
  document.querySelector("#add-playlist-options").innerHTML = state.playlists.map((playlist) => `<button class="add-playlist-option" data-add-playlist="${escapeHTML(playlist.id)}"><span class="playlist-square">♫</span><span>${escapeHTML(playlist.name)}</span></button>`).join("");
  dialogs.addPlaylist.showModal();
}

function showToast(message) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("visible"), 2400);
}

function parseLRC(text) {
  const lines = [];
  const offsetMatch = text.match(/\[offset:([+-]?\d+)\]/i);
  const offsetSeconds = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const timestamps = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const lyric = rawLine.replace(/\[[^\]]+\]/g, "").trim();
    if (!timestamps.length || !lyric) continue;
    for (const [, minutes, seconds, fraction = "0"] of timestamps) {
      const fractionalSeconds = Number(fraction) / (10 ** fraction.length);
      const time = Number(minutes) * 60 + Number(seconds) + fractionalSeconds + offsetSeconds;
      lines.push({ time: Math.max(0, time), text: lyric });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

function formatLrcTimestamp(seconds) {
  const centiseconds = Math.floor(seconds * 100);
  const minutes = Math.floor(centiseconds / 6000).toString().padStart(2, "0");
  const wholeSeconds = Math.floor(centiseconds / 100) % 60;
  const fraction = centiseconds % 100;
  return `[${minutes}:${wholeSeconds.toString().padStart(2, "0")}.${fraction.toString().padStart(2, "0")}]`;
}

function syncLinesFromText(text) {
  return text.split(/\r?\n/)
    .map((line) => line.replace(/(?:\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\])+/g, "").trim())
    .filter((line) => line && !/^\[(?:ar|al|ti|by|re|ve|offset|length|kana|la):/i.test(line));
}

function serializeSyncLines(lines) {
  return lines
    .filter((line) => line.text)
    .map((line) => `${Number.isFinite(line.time) ? formatLrcTimestamp(line.time) : ""}${line.text}`)
    .join("\n");
}

function updateLyricSyncControls() {
  const sync = state.lyricSync;
  const targetIsCurrent = sync && sync.trackName === state.lyricsTargetId;
  const nextLine = sync?.lines[sync.index];
  document.querySelector("#start-lyrics-sync").disabled = !state.lyricsTargetId;
  document.querySelector("#mark-lyric-line").disabled = !targetIsCurrent || !nextLine;
  document.querySelector("#undo-lyric-line").disabled = !targetIsCurrent || !sync?.index;
  document.querySelector("#save-lyrics").disabled = !state.lyricsTargetId || (targetIsCurrent && sync.index < sync.lines.length);
  if (!sync) {
    document.querySelector("#start-lyrics-sync").textContent = "▶ Start line sync";
    document.querySelector("#lyrics-sync-progress").textContent = "Paste lyrics, then sync each line as you hear it.";
  } else if (sync.index >= sync.lines.length) {
    document.querySelector("#start-lyrics-sync").textContent = "↻ Sync again";
    document.querySelector("#lyrics-sync-progress").textContent = `All ${sync.lines.length} lines timed. Save to keep them.`;
  } else {
    document.querySelector("#start-lyrics-sync").textContent = "↻ Restart sync";
    document.querySelector("#lyrics-sync-progress").textContent = `Line ${sync.index + 1} of ${sync.lines.length}: ${sync.lines[sync.index].text}`;
  }
  if (sync) {
    const fullyTimed = sync.index === sync.lines.length;
    state.loadedLyrics = fullyTimed ? { trackName: sync.trackName, timed: true } : null;
    state.lyricLines = fullyTimed ? sync.lines : [];
    document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-lines sync-preview">${sync.lines.map((line, index) => {
      const timestamp = Number.isFinite(line.time) ? formatLrcTimestamp(line.time) : "";
      return `<button class="lyrics-line${index === sync.index ? " active" : ""}${Number.isFinite(line.time) ? " past" : ""}"${Number.isFinite(line.time) ? ` data-seek="${line.time}"` : ""}><small>${timestamp || (index === sync.index ? "NEXT" : "—")}</small>${escapeHTML(line.text)}</button>`;
    }).join("")}</div>`;
    if (fullyTimed) syncLyrics();
  }
}

async function spotifyRequest(url, options) {
  const response = await fetch(url, options);
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error || `Spotify request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function startSpotifySDK() {
  if (state.spotifyPlayer || !window.Spotify) return;
  state.spotifyPlayer = new window.Spotify.Player({
    name: "theleakpage",
    volume: Number(document.querySelector("#volume-control").value) / 100,
    getOAuthToken: async (callback) => {
      try {
        const token = await spotifyRequest("/api/token");
        callback(token.access_token);
      } catch (error) {
        showToast(error.message);
        document.querySelector("#spotify-status").textContent = error.message;
      }
    },
  });
  state.spotifyPlayer.addListener("ready", ({ device_id: deviceId }) => {
    state.spotifyDeviceId = deviceId;
    document.querySelector("#spotify-status").textContent = "Spotify player ready";
  });
  state.spotifyPlayer.addListener("not_ready", () => {
    state.spotifyDeviceId = null;
    document.querySelector("#spotify-status").textContent = "Spotify player disconnected";
  });
  state.spotifyPlayer.addListener("initialization_error", ({ message }) => {
    document.querySelector("#spotify-status").textContent = message;
  });
  state.spotifyPlayer.addListener("authentication_error", ({ message }) => {
    document.querySelector("#spotify-status").textContent = `${message} Reconnect Spotify.`;
  });
  state.spotifyPlayer.addListener("account_error", ({ message }) => {
    document.querySelector("#spotify-status").textContent = `${message} Premium is required.`;
  });
  state.spotifyPlayer.addListener("playback_error", ({ message }) => {
    document.querySelector("#spotify-status").textContent = message;
  });
  state.spotifyPlayer.addListener("player_state_changed", (playerState) => {
    state.spotifyPlayerState = playerState;
    if (!playerState) {
      stopSpotifyPolling();
      renderPlayer();
      return;
    }
    state.spotifyPositionMs = playerState.position;
    if (state.playbackSource === "spotify") {
      const previousTrackId = state.spotifyTrack?.id;
      state.spotifyTrack = {
        ...state.spotifyTrack,
        id: playerState.track_window.current_track.id,
        title: playerState.track_window.current_track.name,
        artists: playerState.track_window.current_track.artists.map((artist) => artist.name),
        album: playerState.track_window.current_track.album.name,
        artwork: playerState.track_window.current_track.album.images[0]?.url || state.spotifyTrack?.artwork || "",
        duration_ms: playerState.duration,
        uri: playerState.track_window.current_track.uri,
      };
      if (previousTrackId && previousTrackId !== state.spotifyTrack.id) {
        const track = {
          ...state.spotifyTrack,
          name: `spotify:${state.spotifyTrack.id}`,
          artist: state.spotifyTrack.artists[0] || "",
          duration: state.spotifyTrack.duration_ms / 1000,
          spotify: true,
        };
        if (dialogs.lyrics.open) void loadLyrics(track);
        state.lyricSync = null;
      }
      if (!playerState.paused) startSpotifyPolling();
      else stopSpotifyPolling();
      renderPlayer();
      if (dialogs.nowPlaying?.open) renderExpandedQueue();
      syncLyrics();
    }
  });
  state.spotifyPlayer.connect().then((connected) => {
    if (connected) document.querySelector("#spotify-status").textContent = "Connecting Spotify player...";
    else document.querySelector("#spotify-status").textContent = "Spotify player unavailable. Refresh and try again.";
  });
}

window.addEventListener("spotify-sdk-ready", startSpotifySDK);

function startSpotifyPolling() {
  if (state.spotifyPollTimer) return;
  // Spotify SDK state_changed events are immediate; poll the local SDK state every 100ms for smooth lyric highlighting.
  state.spotifyPollTimer = setInterval(async () => {
    if (state.playbackSource !== "spotify" || !state.spotifyPlayer) return;
    try {
      const playerState = await state.spotifyPlayer.getCurrentState();
      if (!playerState) return;
      state.spotifyPlayerState = playerState;
      state.spotifyPositionMs = playerState.position;
      renderPlayer();
      syncLyrics();
      if (playerState.paused) stopSpotifyPolling();
    } catch (error) {
      console.error("Could not read Spotify playback position.", error);
    }
  }, 100);
}

function stopSpotifyPolling() {
  if (state.spotifyPollTimer) clearInterval(state.spotifyPollTimer);
  state.spotifyPollTimer = null;
}

async function searchSpotify() {
  const query = searchInput.value.trim();
  if (!query) {
    showToast("Type a song, artist, or album to search Spotify.");
    return;
  }
  const section = document.querySelector("#spotify-results-section");
  const status = document.querySelector("#spotify-results-status");
  section.hidden = false;
  status.textContent = "Searching Spotify...";
  document.querySelector("#spotify-results-list").innerHTML = "";
  try {
    const data = await spotifyRequest(`/api/search?q=${encodeURIComponent(query)}`);
    state.spotifyTracks = data.tracks;
    renderSpotifyResults();
    renderLyricsTrackOptions();
    status.textContent = data.tracks.length ? `${data.tracks.length} Spotify tracks found.` : "No Spotify tracks found.";
  } catch (error) {
    status.textContent = error.message;
    if (error.message.includes("Connect Spotify")) document.querySelector("#spotify-login").focus();
  }
}

function renderSpotifyResults() {
  document.querySelector("#spotify-results-list").innerHTML = state.spotifyTracks.map((track) => `
    <article class="spotify-result" data-spotify-track="${escapeHTML(track.id)}">
      <img src="${escapeHTML(track.artwork)}" alt="" loading="lazy">
      <div class="spotify-result-info"><strong>${escapeHTML(track.title)}</strong><span>${escapeHTML(track.artists.join(", "))}</span><small>${escapeHTML(track.album)}</small></div>
      <button class="spotify-result-play" data-play-spotify="${escapeHTML(track.id)}" aria-label="Play ${escapeHTML(track.title)}">▶</button>
    </article>`).join("");
}

async function playSpotifyTrack(track, startPositionMs = 0) {
  if (!state.spotifyConfigured) {
    showToast("Add Spotify app credentials to .env before connecting.");
    return false;
  }
  if (!state.spotifyDeviceId || !state.spotifyPlayer) {
    showToast("Connect Spotify and wait for the player to become ready.");
    return false;
  }
  if (state.spotifyTrack?.id !== track.id) state.lyricSync = null;
  state.playbackSource = "spotify";
  state.currentId = null;
  state.spotifyTrack = track;
  state.spotifyPositionMs = startPositionMs;
  state.spotifyPlayerState = { paused: false, position: startPositionMs, duration: track.duration_ms };
  audioA.pause();
  audioB.pause();
  renderPlayer();
  state.lyricsTargetId = `spotify:${track.id}`;
  if (dialogs.lyrics.open) await loadLyrics({ ...track, spotify: true, name: `spotify:${track.id}` });
  try {
    await spotifyRequest(`/api/spotify/play?device_id=${encodeURIComponent(state.spotifyDeviceId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uris: [track.uri], position_ms: startPositionMs }),
    });
    document.querySelector("#spotify-status").textContent = "Playing on this device";
    return true;
  } catch (error) {
    document.querySelector("#spotify-status").textContent = error.message;
    showToast(error.message);
    return false;
  }
}

async function seekToLyric(seconds) {
  const track = currentTrackForLyrics();
  if (!track) return;
  const positionMs = Math.round(seconds * 1000);
  if (track.spotify) {
    if (state.playbackSource !== "spotify" || state.spotifyTrack?.id !== track.id) {
      await playSpotifyTrack(track, positionMs);
    } else {
      await state.spotifyPlayer.seek(positionMs);
    }
    return;
  }
  if (state.currentId !== track.name) openTrack(track, false);
  if (audioA.readyState > 0) audioA.currentTime = seconds;
  else audioA.addEventListener("loadedmetadata", () => { audioA.currentTime = seconds; }, { once: true });
}

async function initializeSpotify() {
  try {
    const config = await spotifyRequest("/api/config");
    state.spotifyConfigured = config.spotifyConfigured;
    state.geniusConfigured = config.geniusConfigured;
    state.appleMusicConfigured = config.appleMusicConfigured;
    state.aiLyricsConfigured = config.aiLyricsConfigured;
    document.querySelector("#spotify-import-status").textContent = state.spotifyConfigured
      ? "Ready. Connect your own Spotify account to load playlists."
      : "The site owner needs to add Spotify app credentials to the server .env first.";
    document.querySelector("#apple-import-status").textContent = state.appleMusicConfigured
      ? "Ready. Connect Apple Music to choose playlists."
      : "The site owner needs to configure an Apple Music developer token on the server first.";
    document.querySelector("#spotify-import-help").open = !state.spotifyConfigured;
    document.querySelector("#apple-import-help").open = !state.appleMusicConfigured;
    try {
      await initializeAccountSignIn(config);
    } catch (error) {
      console.error("Could not initialize theleakpage account sign-in.", error);
      document.querySelector("#account-status").textContent = `Could not initialize sign-in: ${error.message}`;
      document.querySelector("#google-sign-in").disabled = true;
      document.querySelector("#apple-sign-in").disabled = true;
    }
    if (!state.spotifyConfigured) {
      document.querySelector("#spotify-status").textContent = "Add Spotify keys in .env";
      return;
    }
    const profile = await spotifyRequest("/api/me");
    document.querySelector("#spotify-status").textContent = `Spotify · ${profile.display_name || profile.id}`;
    state.spotifyConnected = true;
    document.querySelector("#spotify-login-label").textContent = "Connected";
    document.querySelector("#spotify-login").classList.add("is-connected");
    startSpotifySDK();
  } catch (error) {
    if (error.message.includes("Connect Spotify")) {
      document.querySelector("#spotify-status").textContent = "Not connected";
      state.spotifyConnected = false;
      document.querySelector("#spotify-login-label").textContent = "Connect Spotify";
      document.querySelector("#spotify-login").classList.remove("is-connected");
      return;
    }
    document.querySelector("#spotify-status").textContent = error.message;
  }
}

async function generateOriginalLyrics() {
  const track = currentTrackForLyrics();
  if (!track) {
    showToast("Choose a song before generating original lyrics.");
    return;
  }
  if (!state.aiLyricsConfigured) {
    document.querySelector("#ai-lyrics-status").textContent = "Connect OPENAI_API_KEY in .env to enable generation.";
    showToast("ChatGPT lyrics generation is not configured on this server.");
    return;
  }
  const prompt = document.querySelector("#ai-lyrics-prompt").value.trim();
  const button = document.querySelector("#generate-original-lyrics");
  button.disabled = true;
  button.textContent = "Generating…";
  document.querySelector("#ai-lyrics-status").textContent = "Writing original lyrics...";
  try {
    const response = await fetch("/api/ai/lyrics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: titleOf(track),
        artist: track.artist || track.artists?.join(", ") || "",
        prompt,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Lyrics generation failed.");
    document.querySelector("#lyrics-editor").value = data.lyrics;
    document.querySelector("#lyrics-edit-details").open = true;
    document.querySelector("#lyrics-sync-controls").hidden = false;
    document.querySelector("#lyrics-match-status").textContent = "Original AI-generated lyrics · not sourced from this song";
    const lines = data.lyrics.split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
    state.loadedLyrics = { trackName: track.name, timed: false };
    state.lyricLines = lines.map((text) => ({ time: null, text }));
    document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-lines plain-lyrics">${lines.map((line) => `<div class="lyrics-line future">${escapeHTML(line)}</div>`).join("")}</div>`;
    updateLyricSyncControls();
    document.querySelector("#ai-lyrics-status").textContent = "Original lyrics added. Start line sync to match playback.";
    showToast("Original lyrics generated. They are not sourced from the song.");
  } catch (error) {
    console.error("Could not generate original lyrics.", error);
    document.querySelector("#ai-lyrics-status").textContent = error.message;
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "✦ Generate original";
  }
}

async function startLyricSync() {
  const track = currentTrackForLyrics();
  const lines = syncLinesFromText(document.querySelector("#lyrics-editor").value);
  if (!track) {
    showToast("Choose a song before syncing lyrics.");
    return;
  }
  if (!lines.length) {
    showToast("Paste the song's lyrics first.");
    return;
  }
  if (track.spotify && (state.playbackSource !== "spotify" || state.spotifyTrack?.id !== track.id)) {
    const lyricsText = document.querySelector("#lyrics-editor").value;
    const started = await playSpotifyTrack(track);
    if (!started) return;
    document.querySelector("#lyrics-editor").value = lyricsText;
  }
  state.lyricSync = { trackName: track.name, lines: lines.map((text) => ({ text, time: null })), index: 0 };
  state.loadedLyrics = null;
  state.lyricLines = [];
  document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-empty"><span>♫</span><strong>Syncing line 1 of ${lines.length}</strong><p>Listen to the song and mark each line as the artist starts singing it.</p></div>`;
  updateLyricSyncControls();
  if (track.spotify) {
    if (state.spotifyPlayerState?.paused) {
      try {
        await state.spotifyPlayer.resume();
      } catch (error) {
        showToast(`Could not resume Spotify playback: ${error.message}`);
        return;
      }
    }
  } else if (state.currentId !== track.name) {
    if (state.playbackSource === "spotify") state.spotifyPlayer?.pause().catch(() => {});
    state.playbackSource = "local";
    state.spotifyTrack = null;
    stopSpotifyPolling();
    state.currentId = track.name;
    audioA.src = audioURL(track);
    audioA.load();
    state.recent = [track.name, ...state.recent.filter((name) => name !== track.name)].slice(0, 30);
    saveStored("afterhours-recent", state.recent);
    render();
  } else if (audioA.ended) {
    audioA.currentTime = 0;
  }
  if (!track.spotify && audioA.paused) await playAudio(audioA);
}

function markLyricLine() {
  const sync = state.lyricSync;
  if (!sync || sync.trackName !== state.lyricsTargetId || sync.index >= sync.lines.length) return;
  sync.lines[sync.index].time = playbackSeconds();
  sync.index += 1;
  document.querySelector("#lyrics-editor").value = serializeSyncLines(sync.lines);
  updateLyricSyncControls();
}

function undoLyricLine() {
  const sync = state.lyricSync;
  if (!sync || sync.trackName !== state.lyricsTargetId || !sync.index) return;
  sync.index -= 1;
  sync.lines[sync.index].time = null;
  document.querySelector("#lyrics-editor").value = serializeSyncLines(sync.lines);
  updateLyricSyncControls();
}

async function loadLyrics(track) {
  if (!track || typeof track.name !== "string" || !track.name) return;
  state.lastAutoScrolledLyric = null;
  if (track.spotify) {
    await loadSpotifyLyrics(track);
    return;
  }
  if (state.lyricSync?.trackName !== track.name) state.lyricSync = null;
  state.lyricsTargetId = track.name;
  renderLyricsTrackOptions();
  updateLyricSyncControls();
  document.querySelector("#lyrics-track-title").textContent = titleOf(track);
  document.querySelector("#lyrics-match-status").textContent = "Checking your local lyrics...";
  setLyricsArtwork(track);
  const lyricsCover = document.querySelector(".lyrics-cover");
  lyricsCover.style.background = coverStyles[coverIndex(track)];
  lyricsCover.innerHTML = coverURL(track) ? `<img src="${escapeHTML(coverURL(track))}" alt="" loading="lazy">` : "<span>♪</span>";
  document.querySelector("#save-lyrics").disabled = false;
  document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-empty"><span>♫</span><strong>Looking for a match</strong><p>Checking local .lrc files for this track.</p></div>`;
  state.loadedLyrics = null;
  state.lyricLines = [];
  const match = getTrackLyrics(track);
  if (!match) {
    document.querySelector("#lyrics-match-status").textContent = "No local .lrc match · searching LRCLIB...";
    document.querySelector("#lyrics-editor").value = "";
    await loadLocalRemoteLyrics(track);
    return;
  }
  let content = match.text;
  if (!content) {
    try {
      let response = await fetch(`/api/local-lyric?file=${encodeURIComponent(match.name)}`);
      if (response.status === 404) response = await fetch(`/api/lyric?file=${encodeURIComponent(match.name)}`);
      if (!response.ok) throw new Error(`Lyrics request returned ${response.status}`);
      content = (await response.json()).text;
    } catch (error) {
      console.error("Could not load the matching lyrics file.", error);
      document.querySelector("#lyrics-match-status").textContent = "Could not read the matching file";
      renderEmptyLyrics("Couldn't read those lyrics", "Check that the .lrc file is readable, then try again.");
      return;
    }
  }
  document.querySelector("#lyrics-editor").value = content;
  updateLyricSyncControls();
  const timedLines = parseLRC(content);
  const lines = timedLines.length
    ? timedLines
    : content.split(/\r?\n/).map((text) => ({ time: null, text: text.trim() })).filter((line) => line.text);
  if (!lines.length) {
    document.querySelector("#lyrics-match-status").textContent = `${match.name} · no lyrics yet`;
    renderEmptyLyrics("No lyrics added yet", "Paste the words below, or choose a .lrc file.");
    return;
  }
  document.querySelector("#lyrics-edit-details").open = timedLines.length === 0;
  state.loadedLyrics = { trackName: track.name, name: match.name, timed: timedLines.length > 0 };
  state.lyricLines = lines;
  const matchLabel = match.imported
    ? "Saved for this song"
    : match.score === undefined || match.score === 1
      ? "Exact title match"
      : `Title match · ${Math.round(match.score * 100)}%`;
  document.querySelector("#lyrics-match-status").textContent = `${match.name} · ${matchLabel}`;
  document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-lines${timedLines.length ? "" : " plain-lyrics"}">${lines.map((line, index) => `<button class="lyrics-line" data-line="${index}"${Number.isFinite(line.time) ? ` data-seek="${line.time}"` : ""}>${escapeHTML(line.text)}</button>`).join("")}</div>`;
  syncLyrics();
}

async function loadLocalRemoteLyrics(track) {
  try {
    const data = await fetchRemoteLyrics(track);
    if (state.lyricsTargetId !== track.name) return;
    if (data.syncedLyrics) {
      const lines = parseLRC(data.syncedLyrics);
      state.lyricLines = lines;
      state.loadedLyrics = { trackName: track.name, timed: lines.length > 0 };
      document.querySelector("#lyrics-editor").value = data.syncedLyrics;
      document.querySelector("#lyrics-edit-details").open = false;
      document.querySelector("#lyrics-match-status").textContent = lines.length
        ? `Synced lyrics · ${data.source || "LRCLIB"}`
        : "LRCLIB lyrics could not be parsed.";
      document.querySelector("#lyrics-sync-controls").hidden = true;
      document.querySelector("#lyrics-body").innerHTML = lines.length
        ? `<div class="lyrics-lines">${lines.map((line, index) => `<button class="lyrics-line" data-line="${index}" data-seek="${line.time}">${escapeHTML(line.text)}</button>`).join("")}</div>`
        : `<div class="lyrics-empty"><span>♫</span><strong>No timed lines found</strong><p>Add lyrics below to sync them yourself.</p></div>`;
      syncLyrics();
    } else if (data.plainLyrics) {
      const plain = data.plainLyrics.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      state.lyricLines = plain.map((text) => ({ time: null, text }));
      document.querySelector("#lyrics-editor").value = plain.join("\n");
      document.querySelector("#lyrics-edit-details").open = true;
      document.querySelector("#lyrics-match-status").textContent = "Lyrics found · not synced";
      document.querySelector("#lyrics-sync-controls").hidden = false;
      updateLyricSyncControls();
      document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-lines plain-lyrics">${plain.map((line) => `<div class="lyrics-line future">${escapeHTML(line)}</div>`).join("")}</div>`;
    } else {
      document.querySelector("#lyrics-edit-details").open = true;
      document.querySelector("#lyrics-match-status").textContent = "No lyrics found · add your own below";
      document.querySelector("#lyrics-sync-controls").hidden = false;
      updateLyricSyncControls();
      renderEmptyLyrics("No lyrics found", "Paste the words below, then start line sync while this track plays.");
    }
  } catch (error) {
    if (state.lyricsTargetId !== track.name) return;
    console.error("Local track lyrics lookup failed.", error);
    document.querySelector("#lyrics-edit-details").open = true;
    document.querySelector("#lyrics-match-status").textContent = `LRCLIB lookup failed: ${error.message}`;
    document.querySelector("#lyrics-sync-controls").hidden = false;
    updateLyricSyncControls();
    renderEmptyLyrics("Could not look up lyrics", "Check your connection, or paste lyrics below and sync them while the song plays.");
  }
}

function probeTrackDuration(track) {
  if (track.spotify && Number.isFinite(track.duration_ms) && track.duration_ms > 0) {
    return Promise.resolve(track.duration_ms / 1000);
  }
  if (track.name === state.currentId && Number.isFinite(audioA.duration)) return Promise.resolve(audioA.duration);
  if (Number.isFinite(track.duration) && track.duration > 0) return Promise.resolve(track.duration);
  return new Promise((resolve, reject) => {
    const probe = new Audio();
    const timeout = setTimeout(() => {
      probe.removeAttribute("src");
      reject(new Error(`Timed out reading ${titleOf(track)} duration.`));
    }, 10000);
    const cleanup = () => {
      clearTimeout(timeout);
      probe.onloadedmetadata = null;
      probe.onerror = null;
      probe.removeAttribute("src");
    };
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      const duration = probe.duration;
      cleanup();
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error(`Could not read ${titleOf(track)} duration.`));
        return;
      }
      track.duration = duration;
      resolve(duration);
    };
    probe.onerror = () => {
      cleanup();
      reject(new Error(`Could not read ${titleOf(track)} audio metadata.`));
    };
    probe.src = audioURL(track);
    probe.load();
  });
}

async function fetchRemoteLyrics(track, { refresh = false } = {}) {
  if (!track || typeof track.name !== "string" || !track.name) {
    throw new Error("A valid track is required to look up lyrics.");
  }
  if (!refresh) {
    const cached = await readLyricsCache(track.name);
    if (cached) return { ...cached, cached: true };
  }
  const duration = await probeTrackDuration(track).catch((error) => {
    console.warn(`Could not determine duration for ${titleOf(track)}; using title and artist search.`, error);
    return 0;
  });
  const params = new URLSearchParams({
    artist_name: artistOf(track),
    track_name: titleOf(track),
  });
  if (duration > 0) params.set("duration", String(duration));
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(`/api/lyrics?${params}`);
    const data = await response.json();
    if ((response.status === 429 || response.status >= 500) && attempt < 1) {
      const retryAfter = Number(response.headers.get("retry-after")) * 1000;
      const backoff = response.status === 503 ? 5000 : 2500;
      await delay(Math.min(15000, Math.max(retryAfter || 0, backoff)));
      continue;
    }
    if (!response.ok) throw new Error(data.error || `LRCLIB lookup failed (${response.status}).`);
    const result = {
      syncedLyrics: data.syncedLyrics || null,
      plainLyrics: data.plainLyrics || null,
      source: data.source || "LRCLIB",
      notFound: Boolean(data.notFound || (!data.syncedLyrics && !data.plainLyrics)),
    };
    await writeLyricsCache(track.name, result);
    return result;
  }
  throw new Error("LRCLIB is temporarily unavailable after several retries.");
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function scanLibraryLyrics({ automatic = false } = {}) {
  if (state.lyricsScan) {
    if (automatic) return;
    state.lyricsScan.cancelled = true;
    document.querySelector("#scan-library-lyrics").textContent = "Stopping…";
    return;
  }
  const scan = { cancelled: false };
  state.lyricsScan = scan;
  const button = document.querySelector("#scan-library-lyrics");
  const progress = document.querySelector("#library-lyrics-progress");
  button.textContent = automatic ? "Stop background scan" : "Stop scan";
  progress.hidden = false;
  let timed = 0;
  let plain = 0;
  let missing = 0;
  let errors = 0;
  let attempted = 0;
  const tracks = state.tracks.filter((track) => !getTrackLyrics(track));
  for (const [index, track] of tracks.entries()) {
    if (scan.cancelled) break;
    try {
      const result = await fetchRemoteLyrics(track);
      if (result.syncedLyrics && parseLRC(result.syncedLyrics).length) timed += 1;
      else if (result.plainLyrics) plain += 1;
      else missing += 1;
    } catch (error) {
      console.error(`Could not look up lyrics for ${titleOf(track)}.`, error);
      errors += 1;
    }
    attempted = index + 1;
    progress.textContent = `Checking ${attempted}/${tracks.length} · ${timed} synced · ${plain} plain · ${missing} unavailable · ${errors} errors`;
    if (index < tracks.length - 1 && !scan.cancelled) {
      const cached = await readLyricsCache(tracks[index + 1].name).catch((error) => {
        console.error("Could not inspect lyrics cache.", error);
        return null;
      });
      if (!cached) await delay(1600);
    }
  }
  if (state.lyricsScan !== scan) return;
  state.lyricsScan = null;
  button.textContent = "Find lyrics for library";
  progress.textContent = scan.cancelled
    ? `Scan stopped at ${attempted}/${tracks.length} · ${timed} synced · ${plain} plain`
    : `Scan complete · ${timed} synced · ${plain} plain · ${missing} unavailable · ${errors} errors`;
  const current = currentTrackForLyrics();
  if (current && current.name === state.lyricsTargetId && dialogs.lyrics.open) await loadLyrics(current);
}

async function loadSpotifyLyrics(track) {
  state.lastAutoScrolledLyric = null;
  state.lyricsTargetId = track.name;
  state.lyricSync = null;
  state.loadedLyrics = null;
  state.lyricLines = [];
  renderLyricsTrackOptions();
  updateLyricSyncControls();
  document.querySelector("#lyrics-track-title").textContent = titleOf(track);
  document.querySelector("#lyrics-match-status").textContent = "Looking for synced lyrics on LRCLIB...";
  setLyricsArtwork(track);
  const lyricsCover = document.querySelector(".lyrics-cover");
  lyricsCover.style.background = coverStyles[coverIndex(track)];
  lyricsCover.innerHTML = track.artwork ? `<img src="${escapeHTML(track.artwork)}" alt="" loading="lazy">` : "<span>♪</span>";
  document.querySelector("#genius-link").hidden = true;
  document.querySelector("#save-lyrics").disabled = false;
  document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-empty"><span>♫</span><strong>Looking up lyrics</strong><p>Checking LRCLIB for a synced match.</p></div>`;

  const custom = state.importedLyrics[track.name];
  if (custom) {
    const text = typeof custom === "string" ? custom : custom.text;
    document.querySelector("#lyrics-editor").value = text;
    const synced = parseLRC(text);
    const plain = synced.length ? synced : text.split(/\r?\n/).map((line) => ({ time: null, text: line.trim() })).filter((line) => line.text);
    document.querySelector("#lyrics-edit-details").open = synced.length === 0;
    state.lyricLines = plain;
    state.loadedLyrics = { trackName: track.name, timed: synced.length > 0 };
    document.querySelector("#lyrics-match-status").textContent = "Your saved lyrics for this Spotify track";
    document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-lines${synced.length ? "" : " plain-lyrics"}">${plain.map((line, index) => `<button class="lyrics-line" data-line="${index}"${Number.isFinite(line.time) ? ` data-seek="${line.time}"` : ""}>${escapeHTML(line.text)}</button>`).join("")}</div>`;
    document.querySelector("#lyrics-sync-controls").hidden = synced.length > 0;
    await loadGeniusForTrack(track);
    syncLyrics();
    return;
  }

  document.querySelector("#lyrics-sync-controls").hidden = true;
  document.querySelector("#lyrics-editor").value = "";
  try {
    const data = await fetchRemoteLyrics(track);
    if (state.lyricsTargetId !== track.name) return;
    if (data.syncedLyrics) {
      const lines = parseLRC(data.syncedLyrics);
      document.querySelector("#lyrics-edit-details").open = false;
      state.lyricLines = lines;
      state.loadedLyrics = { trackName: track.name, timed: lines.length > 0 };
      document.querySelector("#lyrics-editor").value = data.syncedLyrics;
      document.querySelector("#lyrics-match-status").textContent = lines.length
        ? `Synced lyrics · ${data.source || "LRCLIB"}${data.cached ? " · cached" : ""}`
        : "LRCLIB lyrics could not be parsed.";
      document.querySelector("#lyrics-sync-controls").hidden = true;
      document.querySelector("#lyrics-body").innerHTML = lines.length
        ? `<div class="lyrics-lines">${lines.map((line, index) => `<button class="lyrics-line" data-line="${index}" data-seek="${line.time}">${escapeHTML(line.text)}</button>`).join("")}</div>`
        : `<div class="lyrics-empty"><span>♫</span><strong>No timed lines found</strong><p>Try another version or add lyrics yourself below.</p></div>`;
      syncLyrics();
    } else if (data.plainLyrics) {
      const plain = data.plainLyrics.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      document.querySelector("#lyrics-edit-details").open = true;
      state.lyricLines = plain.map((text) => ({ time: null, text }));
      document.querySelector("#lyrics-editor").value = plain.join("\n");
      document.querySelector("#lyrics-match-status").textContent = "Lyrics found · not synced";
      document.querySelector("#lyrics-sync-controls").hidden = false;
      document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-lines plain-lyrics">${plain.map((line) => `<div class="lyrics-line future">${escapeHTML(line)}</div>`).join("")}</div>`;
    } else {
      document.querySelector("#lyrics-edit-details").open = true;
      document.querySelector("#lyrics-match-status").textContent = "No synced lyrics found on LRCLIB";
      document.querySelector("#lyrics-sync-controls").hidden = true;
      renderEmptyLyrics("No lyrics found", "Paste your lyrics below, then start line sync.");
    }
    await loadGeniusForTrack(track);
  } catch (error) {
    if (state.lyricsTargetId !== track.name) return;
    console.error("Spotify track lyrics lookup failed.", error);
    document.querySelector("#lyrics-match-status").textContent = `Could not load lyrics: ${error.message}`;
    document.querySelector("#lyrics-sync-controls").hidden = true;
    renderEmptyLyrics("Lyrics lookup failed", "Check your connection and try again.");
  }
}

async function loadGeniusForTrack(track) {
  const link = document.querySelector("#genius-link");
  link.hidden = true;
  if (!state.geniusConfigured) return;
  try {
    const query = [titleOf(track), track.artists?.join(", ") || track.artist].filter(Boolean).join(" ");
    const result = await fetch(`/api/genius?q=${encodeURIComponent(query)}`);
    const data = await result.json();
    if (!result.ok) throw new Error(data.error || "Genius search failed.");
    if (data.song?.url && state.lyricsTargetId === track.name) {
      link.href = data.song.url;
      link.textContent = `Genius · ${data.song.artist || "song"} ↗`;
      link.hidden = false;
    }
  } catch (error) {
    console.warn("Genius search failed.", error);
    document.querySelector("#lyrics-match-status").textContent += " · Genius link unavailable";
  }
}

function renderEmptyLyrics(title, description) {
  document.querySelector("#lyrics-body").innerHTML = `<div class="lyrics-empty"><span>♫</span><strong>${escapeHTML(title)}</strong><p>${escapeHTML(description)}</p></div>`;
}

function centerLyricLine(container, line) {
  const containerRect = container.getBoundingClientRect();
  const lineRect = line.getBoundingClientRect();
  const top = container.scrollTop + lineRect.top - containerRect.top
    - (container.clientHeight - lineRect.height) / 2;
  container.scrollTo({ top });
}

function setLyricsTab(tab) {
  const selectedTab = tab === "edit" ? "edit" : "lyrics";
  document.querySelector("#lyrics-layout").dataset.tab = selectedTab;
  document.querySelectorAll("[data-lyrics-tab]").forEach((button) => {
    const active = button.dataset.lyricsTab === selectedTab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  if (selectedTab === "edit") document.querySelector("#lyrics-edit-details").open = true;
}

function syncExpandedLyrics() {
  const lyricContainer = document.querySelector(".expanded-lyrics-lines");
  if (!lyricContainer) return;
  if (!state.loadedLyrics || state.loadedLyrics.trackName !== currentTrackKey() || !state.loadedLyrics.timed) return;
  const position = playbackSeconds();
  let currentIndex = -1;
  state.lyricLines.forEach((line, index) => {
    if (Number.isFinite(line.time) && position >= line.time) currentIndex = index;
  });
  lyricContainer.querySelectorAll(".expanded-lyric-line").forEach((line, index) => {
    line.classList.toggle("active", index === currentIndex);
    line.classList.toggle("past", index < currentIndex);
  });
  const active = lyricContainer.querySelector(".expanded-lyric-line.active");
  const activeKey = `${state.loadedLyrics.trackName}:${currentIndex}`;
  if (active && state.lastExpandedAutoScrolledLyric !== activeKey) {
    centerLyricLine(lyricContainer, active);
    state.lastExpandedAutoScrolledLyric = activeKey;
  }
}

function syncLyrics() {
  syncExpandedLyrics();
  if (!state.loadedLyrics || state.loadedLyrics.trackName !== currentTrackKey()) return;
  if (!state.loadedLyrics.timed) return;
  const position = playbackSeconds();
  let low = 0;
  let high = state.lyricLines.length - 1;
  let currentIndex = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (position >= state.lyricLines[middle].time) {
      currentIndex = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  const lyricContainer = document.querySelector(".lyrics-lines");
  if (!lyricContainer) return;
  lyricContainer.querySelectorAll(".lyrics-line").forEach((line, index) => {
    line.classList.toggle("active", index === currentIndex);
    line.classList.toggle("past", index < currentIndex);
    line.classList.toggle("future", index > currentIndex);
  });
  const active = lyricContainer.querySelector(".lyrics-line.active");
  const activeKey = `${state.loadedLyrics.trackName}:${currentIndex}`;
  if (active && state.lastAutoScrolledLyric !== activeKey) {
    centerLyricLine(lyricContainer, active);
    state.lastAutoScrolledLyric = activeKey;
  }
}

async function saveLyricsForTrack(track, text, filename = titleOf(track)) {
  const trimmed = text.trim();
  if (!trimmed) {
    showToast("Paste lyrics or choose a lyrics file first.");
    return;
  }
  const updatedLyrics = {
    ...state.importedLyrics,
    [track.name]: { name: filename, text: trimmed },
  };
  if (!saveStored("afterhours-lyrics", updatedLyrics)) return;
  state.importedLyrics = updatedLyrics;
  state.lyricSync = null;
  await loadLyrics(track);
  showToast(`Lyrics saved for ${titleOf(track)}.`);
}

async function importLyrics(files) {
  const file = files.find((item) => item.name.toLowerCase().endsWith(".lrc") || item.type.startsWith("text/"));
  if (!file) {
    showToast("Choose an LRC or text lyrics file.");
    return;
  }
  const track = currentTrackForLyrics();
  if (!track) {
    showToast("Choose the song these lyrics belong to first.");
    return;
  }
  try {
    const text = await file.text();
    document.querySelector("#lyrics-editor").value = text;
    await saveLyricsForTrack(track, text, file.name);
  } catch (error) {
    console.error(`Could not read ${file.name}.`, error);
    showToast(`Could not read ${file.name}.`);
  }
}

function renderArtworkOptions(track) {
  const options = document.querySelector("#artwork-options");
  const current = state.editingArtwork;
  const choices = [
    { value: "", label: track.hasCover ? "Embedded cover" : "Generated art", source: track.hasCover ? `/api/cover?file=${encodeURIComponent(track.name)}` : "" },
    ...state.artworkFiles.map((name) => ({ value: `/artwork/${encodeURIComponent(name)}`, label: name, source: `/artwork/${encodeURIComponent(name)}` })),
  ];
  if (current.startsWith("data:image/")) choices.unshift({ value: current, label: "Uploaded cover", source: current });
  options.innerHTML = choices.map((choice) => `<button type="button" class="artwork-choice${choice.value === current ? " selected" : ""}" data-artwork="${escapeHTML(choice.value)}" aria-label="${escapeHTML(choice.label)}" title="${escapeHTML(choice.label)}">${choice.source ? `<img src="${escapeHTML(choice.source)}" alt="" loading="lazy">` : `<span>${escapeHTML(titleOf(track).slice(0, 1).toUpperCase())}</span>`}</button>`).join("");
}

function openMetadataEditor(track) {
  state.editingTrackId = track.name;
  state.editingArtwork = getMetadata(track).artwork || "";
  document.querySelector("#metadata-filename").textContent = titleOf(track);
  document.querySelector("#metadata-artist").value = artistOf(track);
  document.querySelector("#metadata-album").value = albumOf(track);
  renderArtworkOptions(track);
  dialogs.metadata.showModal();
}

async function loadUploadedArtwork(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Choose a JPG, PNG, or WebP image.");
    return;
  }
  try {
    const image = await createImageBitmap(file);
    const size = 512;
    const scale = Math.min(size / image.width, size / image.height, 1);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    state.editingArtwork = canvas.toDataURL("image/jpeg", 0.82);
    const track = state.tracks.find((item) => item.name === state.editingTrackId);
    if (track) renderArtworkOptions(track);
    image.close();
  } catch (error) {
    console.error("Could not process uploaded cover art.", error);
    showToast("Could not use that cover image.");
  }
}

function saveTrackMetadata() {
  const track = state.tracks.find((item) => item.name === state.editingTrackId);
  if (!track) return;
  state.metadata = {
    ...state.metadata,
    [track.name]: {
      artist: document.querySelector("#metadata-artist").value.trim(),
      album: document.querySelector("#metadata-album").value.trim(),
      artwork: state.editingArtwork,
    },
  };
  saveStored("afterhours-metadata", state.metadata);
  dialogs.metadata.close();
  render();
  showToast(`Track details saved for ${titleOf(track)}.`);
}

function downloadCurrent() {
  const track = state.tracks.find((item) => item.name === state.currentId);
  if (!track) return;
  const anchor = document.createElement("a");
  anchor.href = audioURL(track);
  anchor.download = track.fileName || track.name;
  anchor.click();
}

function setupEvents() {
  applyBrightness(readStored("afterhours-brightness", "nocturnal"));
  document.querySelector("#brightness-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "diurnal" ? "nocturnal" : "diurnal";
    applyBrightness(next);
    saveStored("afterhours-brightness", next);
  });
  document.querySelector("#artist-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-artist-id]");
    if (!tab) return;
    state.selectedArtist = tab.dataset.artistId;
    renderArtistStation();
  });
  document.querySelector("#artist-prev").addEventListener("click", () => {
    const index = featuredArtists.findIndex((artist) => artist.id === state.selectedArtist);
    state.selectedArtist = featuredArtists[(index - 1 + featuredArtists.length) % featuredArtists.length].id;
    renderArtistStation();
  });
  document.querySelector("#artist-next").addEventListener("click", () => {
    const index = featuredArtists.findIndex((artist) => artist.id === state.selectedArtist);
    state.selectedArtist = featuredArtists[(index + 1) % featuredArtists.length].id;
    renderArtistStation();
  });
  document.querySelector("#artist-shuffle").addEventListener("click", () => {
    const choices = featuredArtists.filter((artist) => artist.id !== state.selectedArtist);
    state.selectedArtist = choices[Math.floor(Math.random() * choices.length)].id;
    renderArtistStation();
  });
  document.querySelector("#artist-feature").addEventListener("click", (event) => {
    const playButton = event.target.closest("[data-artist-play]");
    if (playButton) {
      const track = findTrack(playButton.dataset.artistPlay);
      if (track) openTrack(track);
      return;
    }
    const followButton = event.target.closest("[data-artist-follow]");
    if (!followButton) return;
    const artistId = followButton.dataset.artistFollow;
    if (state.followedArtists.has(artistId)) state.followedArtists.delete(artistId);
    else state.followedArtists.add(artistId);
    saveStored("afterhours-followed-artists", [...state.followedArtists]);
    renderArtistStation();
  });
  document.querySelector(".main-nav").addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) return;
    state.view = button.dataset.view;
    state.playlistId = null;
    render();
  });
  document.querySelector("#playlist-nav").addEventListener("click", (event) => {
    const button = event.target.closest("[data-playlist]");
    if (!button) return;
    state.view = "playlist";
    state.playlistId = button.dataset.playlist;
    render();
  });
  document.querySelector("#create-playlist").addEventListener("click", () => {
    state.playlistCoverDraft = "";
    document.querySelector("#playlist-name").value = "";
    document.querySelector("#playlist-cover-input").value = "";
    renderPlaylistCoverDraft();
    dialogs.createPlaylist.showModal();
  });
  document.querySelector("#playlist-form").addEventListener("submit", (event) => {
    event.preventDefault();
    createPlaylist(document.querySelector("#playlist-name").value, state.playlistCoverDraft);
    if (!dialogs.createPlaylist.open) return;
    document.querySelector("#playlist-name").value = "";
    state.playlistCoverDraft = "";
    renderPlaylistCoverDraft();
    dialogs.createPlaylist.close();
  });
  document.querySelector("#playlist-cover-input").addEventListener("change", async (event) => {
    await choosePlaylistCover(event.target.files[0]);
    event.target.value = "";
  });
  document.querySelector("#change-playlist-cover").addEventListener("click", () => document.querySelector("#playlist-cover-file").click());
  document.querySelector("#playlist-cover-file").addEventListener("change", async (event) => {
    await updatePlaylistCover(event.target.files[0]);
    event.target.value = "";
  });
  dialogs.createPlaylist.addEventListener("close", () => {
    state.playlistCoverDraft = "";
    renderPlaylistCoverDraft();
  });
  document.querySelector("#add-playlist-options").addEventListener("click", (event) => {
    const button = event.target.closest("[data-add-playlist]");
    if (!button || !state.queuedPlaylistTrack) return;
    const playlist = state.playlists.find((item) => item.id === button.dataset.addPlaylist);
    if (playlist && !playlist.tracks.includes(state.queuedPlaylistTrack.name)) {
      playlist.tracks.push(state.queuedPlaylistTrack.name);
      saveStored("afterhours-playlists", state.playlists);
      render();
      showToast(`Added to ${playlist.name}.`);
    }
    dialogs.addPlaylist.close();
  });
  trackList.addEventListener("click", (event) => {
    const row = event.target.closest(".track-row");
    if (!row) return;
    const track = state.tracks.find((item) => item.name === row.dataset.track);
    const action = event.target.closest("[data-action]");
    if (action?.dataset.action === "like") { event.stopPropagation(); toggleLike(track); return; }
    if (action?.dataset.action === "playlist") { event.stopPropagation(); addToPlaylist(track); return; }
    if (action?.dataset.action === "edit") { event.stopPropagation(); openMetadataEditor(track); return; }
    if (action?.dataset.action === "lyrics") { event.stopPropagation(); openLyrics(track); return; }
    if (action?.dataset.action === "download") return;
    const playlistTrack = track || getPlaylistTracks(state.playlists.find((item) => item.id === state.playlistId))
      .find((item) => item.name === row.dataset.track);
    if (action?.dataset.action === "play") {
      event.stopPropagation();
      if (playlistTrack) openTrack(playlistTrack);
      return;
    }
    if (playlistTrack?.provider === "spotify") {
      if (!event.target.closest("a")) openTrack(playlistTrack);
      return;
    }
    if (playlistTrack?.provider) {
      if (!event.target.closest("a") && playlistTrack.url) window.open(playlistTrack.url, "_blank", "noopener,noreferrer");
      return;
    }
    if (playlistTrack) openTrack(playlistTrack);
  });
  document.querySelector("#import-library-button").addEventListener("click", () => dialogs.import.showModal());
  document.querySelector("#sidebar-import-library-button").addEventListener("click", () => dialogs.import.showModal());
  document.querySelector("#account-login-button").addEventListener("click", () => {
    dialogs.account.showModal();
    if (!state.supabaseClient) {
      updateAccountUI(null);
    } else {
      void state.supabaseClient.auth.getSession().then(({ data, error }) => {
        if (error) throw error;
        updateAccountUI(data.session?.user || null);
      }).catch((error) => {
        console.error("Could not load the account session.", error);
        document.querySelector("#account-status").textContent = `Could not load account status: ${error.message}`;
      });
    }
  });
  document.querySelector("#google-sign-in").addEventListener("click", () => { void signInWithProvider("google"); });
  document.querySelector("#apple-sign-in").addEventListener("click", () => { void signInWithProvider("apple"); });
  document.querySelector("#account-sign-out").addEventListener("click", () => { void signOutAccount(); });
  document.querySelector("#import-spotify-connect").addEventListener("click", () => {
    const button = document.querySelector("#import-spotify-connect");
    if (state.spotifyConnected && button.dataset.reauthorize !== "true") {
      void loadSpotifyPlaylists();
      void loadSpotifyAlbums();
      return;
    }
    if (!state.spotifyConfigured) {
      document.querySelector("#spotify-import-status").textContent = "Spotify is not configured on this theleakpage server yet.";
      return;
    }
    try {
      const importIntent = button.dataset.reauthorize === "true"
        ? readStored("afterhours-import-after-spotify", "playlists")
        : "playlists";
      localStorage.setItem("afterhours-import-after-spotify", JSON.stringify(importIntent));
      location.assign("/login");
    } catch (error) {
      console.error("Could not remember Spotify import intent.", error);
      document.querySelector("#spotify-import-status").textContent = "Could not start Spotify sign-in. Check browser storage settings.";
    }
  });
  document.querySelector("#import-all-spotify").addEventListener("click", () => { void importAllSpotifyMusic(); });
  document.querySelector("#spotify-import-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-import-provider='spotify']");
    if (button && !button.disabled) void importSpotifyPlaylist(button.dataset.importId, button);
  });
  document.querySelector("#spotify-album-import-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-import-album]");
    if (button && !button.disabled) void importSpotifyAlbum(button.dataset.importAlbum, button);
  });
  document.querySelector("#import-apple-connect").addEventListener("click", () => { void loadApplePlaylists(); });
  document.querySelector("#apple-import-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-import-provider='apple']");
    if (button && !button.disabled) void importApplePlaylist(button.dataset.importId, button);
  });
  document.querySelector("#spotify-search").addEventListener("click", searchSpotify);
  document.querySelector("#spotify-login").addEventListener("click", () => {
    if (state.spotifyConnected) {
      showToast("Spotify is connected and ready.");
      return;
    }
    if (!state.spotifyConfigured) {
      showToast("Add your Spotify Client ID and Secret in .env, then restart theleakpage.");
      return;
    }
    location.assign("/login");
  });
  document.querySelector("#close-spotify-results").addEventListener("click", () => {
    document.querySelector("#spotify-results-section").hidden = true;
  });
  document.querySelector("#spotify-results-list").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-play-spotify]");
    if (!button) return;
    const track = state.spotifyTracks.find((item) => item.id === button.dataset.playSpotify);
    if (!track) return;
    if (!await playSpotifyTrack(track)) return;
    openLyrics({ ...track, spotify: true, name: `spotify:${track.id}` });
  });
  const musicFileInput = document.querySelector("#music-file-input");
  document.querySelector("#choose-music-files").addEventListener("click", () => musicFileInput.click());
  musicFileInput.addEventListener("change", async () => {
    await addMusicFiles(musicFileInput.files);
    musicFileInput.value = "";
  });
  const quickAddInput = document.querySelector("#quick-add-music-input");
  const openQuickAdd = () => quickAddInput.click();
  document.querySelector("#quick-add-button").addEventListener("click", openQuickAdd);
  document.querySelector("#overview-add-music").addEventListener("click", openQuickAdd);
  document.querySelector("#overview-open-add").addEventListener("click", openQuickAdd);
  document.querySelector("#expanded-add-music").addEventListener("click", openQuickAdd);
  quickAddInput.addEventListener("change", async () => {
    await addMusicFiles(quickAddInput.files, { visibility: "private" });
    quickAddInput.value = "";
  });
  const dropzone = document.querySelector("#upload-dropzone");
  dropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("is-dragging");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragging"));
  dropzone.addEventListener("drop", async (event) => {
    event.preventDefault();
    dropzone.classList.remove("is-dragging");
    await addMusicFiles(event.dataTransfer.files);
  });
  document.querySelector("#upload-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-play-upload]");
    if (button) openTrack(findTrack(button.dataset.playUpload));
  });
  searchInput.addEventListener("input", render);
  document.querySelector("#play-all").addEventListener("click", () => {
    if (activeTracks()[0]) openTrack(activeTracks()[0]);
    else showToast("No local tracks in this view to play.");
  });
  document.querySelector("#liked-card").addEventListener("click", () => {
    state.view = "favorites"; state.playlistId = null; render();
  });
  document.querySelector("#overview-open-library").addEventListener("click", () => {
    state.view = "all"; state.playlistId = null; render();
  });
  document.querySelector("#overview-see-library").addEventListener("click", () => {
    state.view = "all"; state.playlistId = null; render();
  });
  document.querySelector("#overview-open-mixer").addEventListener("click", () => dialogs.mixer.showModal());
  document.querySelector("#overview-now-playing").addEventListener("click", openNowPlaying);
  document.querySelector("#overview-recent-list").addEventListener("click", (event) => {
    if (event.target.closest("[data-overview-add]")) {
      openQuickAdd();
      return;
    }
    const button = event.target.closest("[data-overview-play]");
    if (button) openTrack(findTrack(button.dataset.overviewPlay));
  });
  document.querySelectorAll("[data-view-link]").forEach((button) => button.addEventListener("click", () => {
    state.view = button.dataset.viewLink; state.playlistId = null; render();
  }));
  document.querySelector("#open-mixer").addEventListener("click", () => dialogs.mixer.showModal());
  document.querySelector("#card-mixer").addEventListener("click", () => dialogs.mixer.showModal());
  document.querySelector("#lyrics-open").addEventListener("click", () => openLyrics());
  document.querySelector("#player-lyrics").addEventListener("click", () => openLyrics());
  document.querySelector("#card-lyrics").addEventListener("click", () => openLyrics());
  document.querySelector(".lyrics-tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-lyrics-tab]");
    if (tab) setLyricsTab(tab.dataset.lyricsTab);
  });
  document.querySelector("#lyrics-play").addEventListener("click", () => document.querySelector("#toggle-play").click());
  document.querySelector("#lyrics-next").addEventListener("click", () => document.querySelector("#next-button").click());
  document.querySelector("#lyrics-previous").addEventListener("click", () => document.querySelector("#previous-button").click());
  document.querySelector("#lyrics-seek").addEventListener("input", (event) => {
    const seek = document.querySelector("#seek-bar");
    seek.value = event.target.value;
    seek.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const nowPlayingTrigger = document.querySelector("#now-playing-trigger");
  nowPlayingTrigger.addEventListener("click", openNowPlaying);
  nowPlayingTrigger.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      openNowPlaying();
    }
  });
  document.querySelector("#close-now-playing").addEventListener("click", () => document.querySelector("#now-playing-dialog").close());
  document.querySelector("#now-playing-dialog").addEventListener("click", (event) => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  });
  document.querySelector("#expanded-toggle-play").addEventListener("click", () => document.querySelector("#toggle-play").click());
  document.querySelector("#expanded-next").addEventListener("click", () => document.querySelector("#next-button").click());
  document.querySelector("#expanded-previous").addEventListener("click", () => document.querySelector("#previous-button").click());
  document.querySelector("#expanded-shuffle").addEventListener("click", () => document.querySelector("#shuffle-button").click());
  document.querySelector("#expanded-repeat").addEventListener("click", () => document.querySelector("#repeat-button").click());
  document.querySelector("#expanded-like").addEventListener("click", () => document.querySelector("#like-current").click());
  document.querySelector("#expanded-lyrics").addEventListener("click", () => openLyrics());
  const expandedFullLyrics = document.querySelector("#expanded-full-lyrics");
  if (expandedFullLyrics) expandedFullLyrics.addEventListener("click", () => openLyrics());
  document.querySelector("#expanded-artwork").addEventListener("click", () => openLyrics());
  document.querySelector("#expanded-see-library").addEventListener("click", () => {
    document.querySelector("#now-playing-dialog").close();
    state.view = "all";
    state.playlistId = null;
    render();
  });
  document.querySelector("#expanded-queue-list").addEventListener("click", async (event) => {
    const item = event.target.closest("[data-preview-track]");
    if (!item) return;
    if (item.dataset.spotify === "true") {
      const track = state.spotifyTracks.find((candidate) => `spotify:${candidate.id}` === item.dataset.previewTrack);
      if (track) await playSpotifyTrack(track);
      return;
    }
    const track = findTrack(item.dataset.previewTrack);
    if (track) openTrack(track);
  });
  document.querySelector("#expanded-seek").addEventListener("input", (event) => {
    const track = playingTrack();
    if (!track) return;
    const duration = track.duration || 0;
    const position = Number(event.target.value) / 1000 * duration;
    if (state.playbackSource === "spotify") {
      state.spotifyPlayer?.seek(Math.round(position * 1000))
        .catch((error) => showToast(`Could not seek Spotify playback: ${error.message}`));
    } else if (audioA.duration) {
      audioA.currentTime = position;
    }
  });
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => document.querySelector(`#${button.dataset.close}`).close()));
  Object.values(dialogs).forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }));
  document.querySelector("#toggle-play").addEventListener("click", () => {
    if (state.playbackSource === "spotify") {
      const method = state.spotifyPlayerState?.paused === false ? "pause" : "resume";
      state.spotifyPlayer?.[method]().catch((error) => showToast(`Spotify playback error: ${error.message}`));
      return;
    }
    if (!state.currentId) { openTrack(activeTracks()[0]); return; }
    if (audioA.paused) playAudio(audioA);
    else audioA.pause();
  });
  document.querySelector("#next-button").addEventListener("click", () => playNext(1));
  document.querySelector("#previous-button").addEventListener("click", () => {
    if (state.playbackSource === "spotify") { playNext(-1); return; }
    if (audioA.currentTime > 3) audioA.currentTime = 0;
    else playNext(-1);
  });
  document.querySelector("#shuffle-button").addEventListener("click", (event) => {
    state.shuffle = !state.shuffle;
    event.currentTarget.classList.toggle("active", state.shuffle);
  });
  document.querySelector("#repeat-button").addEventListener("click", (event) => {
    state.repeat = !state.repeat;
    audioA.loop = state.repeat;
    event.currentTarget.classList.toggle("active", state.repeat);
  });
  audioA.addEventListener("play", () => {
    renderPlayer();
    if (state.playbackSource === "local" && !state.localSyncTimer) {
      state.localSyncTimer = setInterval(() => {
        if (state.playbackSource === "local" && !audioA.paused) syncLyrics();
      }, 100);
    }
    if (state.autoMixEnabled) setTimeout(() => { void planAutomaticMix(); }, 100);
  });
  audioA.addEventListener("pause", () => {
    renderPlayer();
    if (state.localSyncTimer) clearInterval(state.localSyncTimer);
    state.localSyncTimer = null;
  });
  audioA.addEventListener("timeupdate", () => {
    if (state.playbackSource !== "local") return;
    const duration = audioA.duration || 0;
    document.querySelector("#elapsed-time").textContent = formatTime(audioA.currentTime);
    document.querySelector("#total-time").textContent = formatTime(duration);
    document.querySelector("#seek-bar").value = duration ? Math.round(audioA.currentTime / duration * 1000) : 0;
    renderExpandedPlayer();
    renderLyricsControls();
    syncLyrics();
    if (state.autoMixEnabled && Date.now() >= state.autoMixRetryAt) void planAutomaticMix();
  });
  audioA.addEventListener("loadedmetadata", () => {
    const track = state.tracks.find((item) => item.name === state.currentId);
    if (track) track.duration = audioA.duration;
    document.querySelector("#total-time").textContent = formatTime(audioA.duration);
    renderLyricsControls();
    render();
  });
  audioA.addEventListener("ended", () => { if (!state.repeat) playNext(1); });
  document.querySelector("#seek-bar").addEventListener("input", (event) => {
    if (state.playbackSource === "spotify" && state.spotifyTrack) {
      state.spotifyPlayer?.seek(Number(event.target.value) / 1000 * state.spotifyTrack.duration_ms)
        .catch((error) => showToast(`Could not seek Spotify playback: ${error.message}`));
      return;
    }
    if (audioA.duration) audioA.currentTime = Number(event.target.value) / 1000 * audioA.duration;
  });
  const volumeControl = document.querySelector("#volume-control");
  const expandedVolumeControl = document.querySelector("#expanded-volume-control");
  const lyricsVolumeControl = document.querySelector("#lyrics-volume");
  const volumeControls = [volumeControl, expandedVolumeControl, lyricsVolumeControl];
  volumeControls.slice(1).forEach((control) => {
    control.value = volumeControl.value;
    control.addEventListener("input", (event) => {
      volumeControl.value = event.target.value;
      volumeControl.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
  volumeControl.addEventListener("input", (event) => {
    volumeControls.forEach((control) => { control.value = event.target.value; });
    if (state.playbackSource === "spotify") {
      state.spotifyPlayer?.setVolume(Number(event.target.value) / 100)
        .catch((error) => showToast(`Could not change Spotify volume: ${error.message}`));
    }
    if (state.masterGain && state.audioContext) state.masterGain.gain.setTargetAtTime(Number(event.target.value) / 100, state.audioContext.currentTime, 0.02);
    else audioA.volume = Number(event.target.value) / 100;
  });
  document.querySelector("#like-current").addEventListener("click", () => {
    if (state.playbackSource === "spotify") {
      showToast("Spotify library saving is not available from the Web Playback SDK.");
      return;
    }
    toggleLike(state.tracks.find((track) => track.name === state.currentId));
  });
  document.querySelector("#download-current").addEventListener("click", downloadCurrent);
  document.querySelector("#sort-select").addEventListener("change", (event) => {
    state.sort = event.currentTarget.value;
    render();
  });
  document.querySelector("#crossfader").addEventListener("input", updateCrossfader);
  document.querySelector("#automix-button").addEventListener("click", toggleAutoMix);
  document.querySelector("#scan-library-lyrics").addEventListener("click", scanLibraryLyrics);
  document.querySelector("#deck-b-select").addEventListener("change", (event) => {
    if (state.autoMixTimer || state.autoMixAnimation) cancelAutoMix("AutoMix transition cancelled after Deck B changed.");
    const track = state.tracks.find((item) => item.name === event.target.value);
    state.deckBId = track?.name || null;
    document.querySelector("#deck-b-title").textContent = track ? titleOf(track) : "Choose a track";
    audioB.pause();
    audioB.playbackRate = 1;
    document.querySelector("#deck-b-play").innerHTML = "▶ &nbsp; Play deck B";
    document.querySelector("#deck-b-status").textContent = "STANDBY";
    if (track) {
      audioB.src = audioURL(track);
      audioB.load();
    }
    updateCrossfader();
  });
  document.querySelector("#deck-b-play").addEventListener("click", async (event) => {
    if (!state.deckBId) { showToast("Choose a track for deck B first."); return; }
    const button = event.currentTarget;
    if (audioB.paused) {
      await playAudio(audioB);
      button.innerHTML = "Ⅱ &nbsp; Pause deck B";
      document.querySelector("#deck-b-status").textContent = "PLAYING";
    } else {
      audioB.pause();
      button.innerHTML = "▶ &nbsp; Play deck B";
      document.querySelector("#deck-b-status").textContent = "STANDBY";
    }
  });
  document.querySelectorAll(".eq-controls").forEach((group) => group.addEventListener("input", (event) => {
    const control = event.target.closest("[data-band]");
    if (!control) return;
    const deck = state.decks[group.dataset.deck];
    if (deck && state.audioContext) deck[control.dataset.band].gain.setTargetAtTime(Number(control.value), state.audioContext.currentTime, 0.02);
    control.nextElementSibling.textContent = `${Number(control.value) > 0 ? "+" : ""}${control.value}`;
  }));
  const fileInput = document.querySelector("#lyrics-file-input");
  document.querySelector("#import-lyrics").addEventListener("click", () => fileInput.click());
  document.querySelector("#lyrics-body").addEventListener("click", (event) => {
    const line = event.target.closest("[data-seek]");
    if (line) seekToLyric(Number(line.dataset.seek)).catch((error) => showToast(`Could not seek to lyric: ${error.message}`));
  });
  fileInput.addEventListener("change", async () => {
    await importLyrics([...fileInput.files]);
    fileInput.value = "";
  });
  document.querySelector("#generate-original-lyrics").addEventListener("click", generateOriginalLyrics);
  document.querySelector("#lyrics-track-select").addEventListener("change", async (event) => {
    state.lyricsTargetId = event.target.value || null;
    const localTrack = state.tracks.find((item) => item.name === state.lyricsTargetId);
    const spotifyTrack = state.spotifyTracks.find((item) => `spotify:${item.id}` === state.lyricsTargetId);
    const track = localTrack || (spotifyTrack ? { ...spotifyTrack, spotify: true, name: `spotify:${spotifyTrack.id}` } : null);
    if (track) await loadLyrics(track);
    else {
      document.querySelector("#lyrics-track-title").textContent = "Choose a song";
      document.querySelector("#lyrics-match-status").textContent = "Select a track to add its lyrics";
      document.querySelector("#lyrics-editor").value = "";
      document.querySelector("#save-lyrics").disabled = true;
      document.querySelector("#lyrics-sync-controls").hidden = true;
      renderEmptyLyrics("No song selected", "Choose a song above, then paste the lyrics or add an LRC file.");
    }
  });
  document.querySelector("#lyrics-editor").addEventListener("input", () => {
    if (!state.lyricSync) return;
    state.lyricSync = null;
    updateLyricSyncControls();
  });
  document.querySelector("#start-lyrics-sync").addEventListener("click", startLyricSync);
  document.querySelector("#mark-lyric-line").addEventListener("click", markLyricLine);
  document.querySelector("#undo-lyric-line").addEventListener("click", undoLyricLine);
  document.querySelector("#save-lyrics").addEventListener("click", async () => {
    const track = currentTrackForLyrics();
    if (track) await saveLyricsForTrack(track, document.querySelector("#lyrics-editor").value);
  });
  document.querySelector("#metadata-form").addEventListener("submit", (event) => {
    event.preventDefault();
    saveTrackMetadata();
  });
  document.querySelector("#artwork-options").addEventListener("click", (event) => {
    const choice = event.target.closest("[data-artwork]");
    if (!choice) return;
    state.editingArtwork = choice.dataset.artwork;
    const track = state.tracks.find((item) => item.name === state.editingTrackId);
    if (track) renderArtworkOptions(track);
  });
  document.querySelector("#artwork-file-input").addEventListener("change", async (event) => {
    await loadUploadedArtwork(event.target.files[0]);
    event.target.value = "";
  });
  document.querySelector("#back-button").addEventListener("click", () => history.back());
  document.querySelector("#forward-button").addEventListener("click", () => history.forward());
  document.addEventListener("keydown", (event) => {
    if (event.code === "Space" && state.lyricSync && dialogs.lyrics.open && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      markLyricLine();
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault(); searchInput.focus();
    } else if (event.code === "Space" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      event.preventDefault(); document.querySelector("#toggle-play").click();
    } else if (event.key === "Escape") {
      Object.values(dialogs).forEach((dialog) => { if (dialog.open) dialog.close(); });
    }
  });
}

async function openLyrics(track = null) {
  if (!track && state.playbackSource === "spotify" && state.spotifyTrack) {
    track = {
      ...state.spotifyTrack,
      name: `spotify:${state.spotifyTrack.id}`,
      artist: state.spotifyTrack.artists.join(", "),
      album: state.spotifyTrack.album,
      duration: state.spotifyTrack.duration_ms / 1000,
      spotify: true,
    };
  }
  if (!track && state.currentId) track = state.tracks.find((item) => item.name === state.currentId);
  if (!track) track = currentTrackForLyrics();
  setLyricsTab("lyrics");
  if (!dialogs.lyrics.open) dialogs.lyrics.showModal();
  renderLyricsTrackOptions();
  if (!track && state.lyricsTargetId) track = state.tracks.find((item) => item.name === state.lyricsTargetId);
  if (track) await loadLyrics(track);
  else {
    state.lyricsTargetId = null;
    document.querySelector("#lyrics-track-select").value = "";
    document.querySelector("#lyrics-track-title").textContent = "Choose a song";
    document.querySelector("#lyrics-match-status").textContent = "Select a track to add its lyrics";
    document.querySelector("#lyrics-editor").value = "";
    document.querySelector("#save-lyrics").disabled = true;
    renderEmptyLyrics("No song selected", "Choose a song above, then paste the lyrics or add an LRC file.");
    updateLyricSyncControls();
  }
}

async function init() {
  setupEvents();
  const callbackURL = new URL(location.href);
  const importAfterSpotify = readStored("afterhours-import-after-spotify", false);
  if (callbackURL.searchParams.has("connected")) {
    showToast("Spotify connected. Search for tracks to start playback.");
    callbackURL.searchParams.delete("connected");
    history.replaceState({}, "", callbackURL);
  }
  if (callbackURL.searchParams.has("error")) {
    const error = callbackURL.searchParams.get("error");
    showToast(error === "spotify_config"
      ? "Add Spotify credentials to .env, then restart theleakpage."
      : "Spotify sign-in failed. Check your app settings and redirect URI, then try again.");
    callbackURL.searchParams.delete("error");
    history.replaceState({}, "", callbackURL);
  }
  try {
    const tracksResponse = await fetch("/api/tracks");
    if (!tracksResponse.ok) throw new Error(`The music server could not load your tracks (${tracksResponse.status}).`);
    state.tracks = await tracksResponse.json();
    try {
      state.privateTracks = await readPrivateTracks();
      state.tracks.push(...state.privateTracks);
    } catch (error) {
      console.error("Could not restore private music from this browser.", error);
      showToast("Your local private music could not be loaded. Check browser storage permissions.");
    }
    render();
    void calculateLibraryDurations();
    const [lyricsResponse, artworksResponse] = await Promise.all([
      fetch("/api/lyrics/files").then((response) => response.status === 404 ? fetch("/api/lyrics") : response),
      fetch("/api/artworks"),
    ]);
    if (lyricsResponse.ok) state.lyricsFiles = await lyricsResponse.json();
    else console.warn(`Could not list local lyric files (${lyricsResponse.status}); the music library is still available.`);
    if (artworksResponse.ok) state.artworkFiles = await artworksResponse.json();
    else console.warn(`Could not list artwork files (${artworksResponse.status}); the music library is still available.`);
    await initializeSpotify();
    if (importAfterSpotify) {
      localStorage.removeItem("afterhours-import-after-spotify");
      if (state.spotifyConnected) {
        dialogs.import.showModal();
        if (importAfterSpotify === "all") await importAllSpotifyMusic();
        else await Promise.all([loadSpotifyPlaylists(), loadSpotifyAlbums()]);
      }
    }
    setTimeout(() => { void scanLibraryLyrics({ automatic: true }); }, 1500);
  } catch (error) {
    console.error("Could not load the music library.", error);
    document.querySelector("#track-list").innerHTML = `<div class="empty-state"><span>!</span><strong>Couldn’t load your library</strong><p>Start theleakpage with <code>python3 server.py</code> and refresh this page.</p></div>`;
  }
}

init();
