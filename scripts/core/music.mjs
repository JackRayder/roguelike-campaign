import {ID, flag, flags, gm} from "./services.mjs";

const ROOT = "modules/" + ID + "/";
const keyPattern = /^[a-z0-9][a-z0-9-]*$/;
const prefix = "Рогалик — ";
let queue = Promise.resolve();

function requireGM() {
  if (!gm()) throw Error("Музыкальная библиотека доступна только активному GM.");
}

export function validateMusicCatalog(catalog) {
  if (catalog?.schemaVersion !== 1 || !Array.isArray(catalog.categories) || !Array.isArray(catalog.tracks)) {
    throw Error("Неизвестный формат музыкального каталога.");
  }
  const categories = new Map();
  for (const c of catalog.categories) {
    if (!keyPattern.test(c.id ?? "") || categories.has(c.id) || typeof c.name !== "string" || !c.name.trim() ||
        !["music", "environment"].includes(c.channel)) throw Error("Некорректная категория музыки: " + c.id);
    categories.set(c.id, c);
  }
  const tracks = new Set(), paths = new Set();
  for (const t of catalog.tracks) {
    if (!keyPattern.test(t.id ?? "") || tracks.has(t.id) || !categories.has(t.category) ||
        typeof t.title !== "string" || !t.title.trim() ||
        typeof t.path !== "string" || !t.path.startsWith("audio/" + t.category + "/") ||
        !/^audio\/[a-z0-9-]+\/[a-z0-9-]+\.mp3$/.test(t.path) || paths.has(t.path) ||
        typeof t.repeat !== "boolean" || (t.repeatRevision !== undefined && (!Number.isSafeInteger(t.repeatRevision) || t.repeatRevision < 1)) || !Number.isFinite(t.volume) || t.volume < 0 || t.volume > 1 ||
        !Number.isFinite(t.duration) || t.duration <= 0 ||
        !/^[a-f0-9]{64}$/.test(t.sha256 ?? "")) throw Error("Некорректный трек: " + t.id);
    tracks.add(t.id); paths.add(t.path);
  }
  return catalog;
}

async function loadCatalog() {
  const response = await fetch(ROOT + "audio/catalog.json", {cache: "no-cache"});
  if (!response.ok) throw Error("Не удалось загрузить музыкальный каталог: " + response.status);
  return validateMusicCatalog(await response.json());
}
const managedPlaylist = (p, category) => flag(p, "role") === "musicPlaylist" && flag(p, "musicCategory") === category;
const managedTrack = (s, id) => flag(s, "role") === "musicTrack" && flag(s, "musicTrackId") === id;
const locate = (track) => {
  const playlist = game.playlists.find(p => managedPlaylist(p, track.category));
  const sound = playlist?.sounds.find(s => managedTrack(s, track.id) || s.path === ROOT + track.path);
  return {playlist, sound};
};

async function provision(catalog) {
  requireGM();
  const result = {playlists: 0, tracks: 0};
  for (const category of catalog.categories) {
    requireGM();
    let playlist = game.playlists.find(p => managedPlaylist(p, category.id));
    if (!playlist) {
      const cls = globalThis.CONFIG?.Playlist?.documentClass ?? globalThis.Playlist;
      if (!cls) throw Error("Класс Playlist не найден.");
      playlist = await cls.create({
        name: prefix + category.name,
        description: "Музыкальная библиотека кампании. Выбор трека вручную.",
        channel: category.channel,
        mode: globalThis.CONST?.PLAYLIST_MODES?.DISABLED ?? -1,
        fade: 1000,
        playing: false,
        flags: flags("musicPlaylist", {musicCategory: category.id})
      });
      if (!playlist) throw Error("Не удалось создать плейлист: " + category.name);
      result.playlists++;
    }
    // Apply an explicitly versioned repeat default once, only to module-owned sounds
    // still using the official asset. Later user changes and custom files stay untouched.
    const updates = [];
    for (const t of catalog.tracks.filter(t => t.category === category.id && t.repeatRevision !== undefined)) {
      for (const sound of playlist.sounds) {
        if (!managedTrack(sound, t.id) || sound.path !== ROOT + t.path ||
            (flag(sound, "musicRepeatRevision") ?? 0) >= t.repeatRevision) continue;
        updates.push({
          _id: sound.id,
          repeat: t.repeat,
          ["flags." + ID + ".musicRepeatRevision"]: t.repeatRevision
        });
      }
    }
    if (updates.length) {
      requireGM();
      await playlist.updateEmbeddedDocuments("PlaylistSound", updates);
    }
    const missing = catalog.tracks.filter(t => t.category === category.id &&
      !playlist.sounds.some(s => managedTrack(s, t.id) || s.path === ROOT + t.path));
    if (missing.length) {
      requireGM();
      await playlist.createEmbeddedDocuments("PlaylistSound", missing.map(t => ({
        name: t.title,
        description: t.description ?? "",
        channel: category.channel,
        path: ROOT + t.path,
        volume: t.volume,
        repeat: t.repeat,
        playing: false,
        flags: flags("musicTrack", {musicTrackId: t.id, ...(t.repeatRevision === undefined ? {} : {musicRepeatRevision: t.repeatRevision})})
      })));
      result.tracks += missing.length;
    }
  }
  return result;
}

// Only the active GM provisions playlists; serialise simultaneous sync calls.
// Never start music, rename or remove world documents. Versioned defaults apply once only.
export function syncMusicLibrary(catalog = null) {
  const job = queue.then(async () => {
    requireGM();
    return provision(catalog === null ? await loadCatalog() : validateMusicCatalog(catalog));
  });
  queue = job.catch(() => {});
  return job;
}

async function findTrack(id) {
  requireGM();
  const catalog = await loadCatalog();
  const track = catalog.tracks.find(t => t.id === id);
  if (!track) throw Error("Неизвестный музыкальный трек: " + id);
  let found = locate(track);
  if (!found.sound) {
    await syncMusicLibrary(catalog);
    found = locate(track);
  }
  if (!found.sound) throw Error("Трек не найден в плейлисте: " + id);
  return {track, ...found};
}

// Explicit GM-controlled playback for macros, scenes and future boss integrations.
async function play(id) {
  const {playlist, sound} = await findTrack(id);
  requireGM();
  return playlist.playSound(sound);
}
async function stop(id) {
  const {playlist, sound} = await findTrack(id);
  requireGM();
  return playlist.stopSound(sound);
}

// A transition stops other module-managed music only. Personal playlists,
// environmental ambience and effects are never stopped by this command.
async function switchTo(id) {
  const {playlist, sound, track} = await findTrack(id);
  requireGM();
  const lists = await loadCatalog();
  if (lists.categories.find(c => c.id === track.category)?.channel !== "music") {
    throw Error("Переход предназначен только для музыкальных треков.");
  }
  const musicCategories = new Set(lists.categories.filter(c => c.channel === "music").map(c => c.id));
  for (const other of game.playlists) {
    if (flag(other, "role") !== "musicPlaylist" || !musicCategories.has(flag(other, "musicCategory"))) continue;
    for (const s of other.sounds) {
      if (s === sound || !s.playing || flag(s, "role") !== "musicTrack") continue;
      requireGM();
      await other.stopSound(s);
    }
  }
  requireGM();
  return playlist.playSound(sound);
}

export const music = {
  sync: syncMusicLibrary,
  list: async () => { requireGM(); return loadCatalog(); },
  play, stop, switchTo
};
