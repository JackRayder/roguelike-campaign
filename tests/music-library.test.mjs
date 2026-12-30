import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {ID} from "../scripts/core/services.mjs";
import {music, syncMusicLibrary, validateMusicCatalog} from "../scripts/core/music.mjs";

const catalog = JSON.parse(readFileSync(new URL("../audio/catalog.json", import.meta.url), "utf8"));
const theme = catalog.tracks[0];
function fixture() {
  const gm = {id: "gm", isGM: true};
  const users = [gm]; users.activeGM = gm;
  const playlists = [];
  const doc = data => ({...structuredClone(data), getFlag(scope,key) { return this.flags?.[scope]?.[key]; }});
  globalThis.game = {user: gm, users, playlists};
  globalThis.CONST = {PLAYLIST_MODES: {DISABLED: -1}};
  globalThis.CONFIG = {Playlist: {documentClass: {
    async create(data) {
      const p = doc(data); p.sounds = [];
      p.createEmbeddedDocuments = async (type, sounds) => {
        assert.equal(type, "PlaylistSound");
        for (const sound of sounds) p.sounds.push(doc({...sound, id: "sound-" + p.sounds.length}));
      };
      p.updateEmbeddedDocuments = async (type, updates) => {
        assert.equal(type, "PlaylistSound");
        for (const {_id, repeat, ...flags} of updates) {
          const sound = p.sounds.find(s => s.id === _id);
          assert.ok(sound);
          sound.repeat = repeat;
          sound.flags[ID].musicRepeatRevision = flags["flags." + ID + ".musicRepeatRevision"];
        }
      };
      p.playSound = async s => {s.playing = true; return p;};
      p.stopSound = async s => {s.playing = false; return p;};
      playlists.push(p);
      return p;
    }
  }}};
  globalThis.fetch = async (url) => {
    assert.equal(url, "modules/" + ID + "/audio/catalog.json");
    return {ok: true, json: async () => structuredClone(catalog)};
  };
  return {playlists, gm, users, doc};
}

test("catalog validates and approved audio matches SHA-256", () => {
  assert.equal(validateMusicCatalog(catalog).categories.length, 6);
  assert.equal(theme.id, "abdul-alhazred-theme");
  for (const track of catalog.tracks) {
    const file = readFileSync(new URL("../" + track.path, import.meta.url));
    assert.equal(createHash("sha256").update(file).digest("hex"), track.sha256);
  }
  const bad = structuredClone(catalog); bad.tracks[0].path = "audio/characters/../test.mp3";
  assert.throws(() => validateMusicCatalog(bad), /Некорректный трек/);
  const dup = structuredClone(catalog); dup.tracks.push({...dup.tracks[0]});
  assert.throws(() => validateMusicCatalog(dup), /Некорректный трек/);
});

test("GM auto sync creates six manual playlists, never plays or duplicates, preserves custom settings", async () => {
  const f = fixture();
  f.playlists.push(f.doc({name:"Рогалик — Персонажи", sounds:[]}));
  const [first, second] = await Promise.all([syncMusicLibrary(), syncMusicLibrary()]);
  assert.deepEqual(first, {playlists:6, tracks:catalog.tracks.length});
  assert.deepEqual(second, {playlists:0, tracks:0});
  assert.equal(f.playlists.length, 7);
  const p = f.playlists.find(p => p.getFlag(ID,"musicCategory")==="characters");
  assert.equal(p.mode, -1);
  assert.equal(p.sounds[0].path, "modules/" + ID + "/" + theme.path);
  assert.equal(p.sounds[0].playing, false);
  p.name="Мои герои"; p.sounds[0].volume=0.25; p.sounds[0].name="Мой Абдул";
  await music.sync();
  assert.equal(p.name,"Мои герои"); assert.equal(p.sounds[0].volume,0.25); assert.equal(p.sounds[0].name,"Мой Абдул");
  game.user={id:"player",isGM:false};
  await assert.rejects(music.sync(), /активному GM/);
  await assert.rejects(music.play(theme.id), /активному GM/);
  game.user={id:"gm2",isGM:true};
  await assert.rejects(music.sync(), /активному GM/);
  game.user=f.gm;
  assert.deepEqual(await music.sync(),{playlists:0,tracks:0});
});

test("playback is explicit, transition preserves user audio and environment", async () => {
  const f=fixture();
  await music.sync();
  const p=f.playlists.find(p=>p.getFlag(ID,"musicCategory")==="characters"), a=p.sounds[0];
  const combat=f.playlists.find(p=>p.getFlag(ID,"musicCategory")==="combat");
  const env=f.playlists.find(p=>p.getFlag(ID,"musicCategory")==="ambience");
  const other=f.doc({playing:true,flags:{[ID]:{role:"musicTrack",musicTrackId:"old"}}});
  const ambient=f.doc({playing:true,flags:{[ID]:{role:"musicTrack",musicTrackId:"wind"}}});
  const custom=f.doc({playing:true}); combat.sounds.push(other,custom); env.sounds.push(ambient);
  await music.play(theme.id); assert.equal(a.playing,true);
  await music.stop(theme.id); assert.equal(a.playing,false);
  await music.switchTo(theme.id);
  assert.equal(a.playing,true); assert.equal(other.playing,false);
  assert.equal(ambient.playing,true); assert.equal(custom.playing,true);
  await assert.rejects(music.play("unknown"),/Неизвестный музыкальный трек/);
});

test("existing worlds receive the newly approved vampire theme without duplicates or changed user settings", async () => {
  const f = fixture();
  const vampire = catalog.tracks.find(t => t.id === "vampire-magus-theme");
  assert.ok(vampire);
  assert.equal(vampire.category, "characters");
  assert.equal(vampire.path, "audio/characters/vampire-magus-waltz-of-crimson-twilight-empty-halls.mp3");
  const previous = {...catalog, tracks: catalog.tracks.filter(t => t.id !== vampire.id)};
  await syncMusicLibrary(previous);
  const p = f.playlists.find(p => p.getFlag(ID,"musicCategory")==="characters");
  p.sounds[0].volume = 0.3;
  const result = await music.sync();
  assert.deepEqual(result, {playlists:0,tracks:1});
  assert.equal(p.sounds[0].volume, 0.3);
  assert.deepEqual(await music.sync(), {playlists:0,tracks:0});
  const sound = p.sounds.find(s => s.getFlag(ID,"musicTrackId")===vampire.id);
  assert.equal(sound.path, "modules/" + ID + "/" + vampire.path);
  assert.equal(sound.playing, false);
  await music.play(vampire.id);
  assert.equal(sound.playing, true);
});

test("approved Pilgrim's Vow Campfire theme is imported on upgrade without affecting prior tracks", async () => {
  const f = fixture();
  const rogue = catalog.tracks.find(t => t.id === "vampire-rogue-theme");
  assert.ok(rogue);
  assert.equal(rogue.category, "characters");
  assert.equal(rogue.path, "audio/characters/vampire-rogue-the-pilgrims-vow-campfire.mp3");
  const old = {...catalog, tracks: catalog.tracks.filter(t => t.id !== rogue.id)};
  await syncMusicLibrary(old);
  const p = f.playlists.find(p => p.getFlag(ID,"musicCategory")==="characters");
  const prior = p.sounds[0]; prior.volume = 0.41;
  assert.deepEqual(await music.sync(), {playlists:0, tracks:1});
  assert.equal(prior.volume, 0.41);
  assert.deepEqual(await music.sync(), {playlists:0, tracks:0});
  const s = p.sounds.find(s => s.getFlag(ID,"musicTrackId") === rogue.id);
  assert.equal(s.path,"modules/" + ID + "/" + rogue.path);
  assert.equal(s.playing,false);
  await music.play(rogue.id);
  assert.equal(s.playing,true);
});

test("approved Zombie Sorcerer Storm Unleashed theme is imported on upgrade without affecting prior tracks", async () => {
  const f = fixture();
  const zombie = catalog.tracks.find(t => t.id === "zombie-sorcerer-theme");
  assert.ok(zombie);
  assert.equal(zombie.category, "characters");
  assert.equal(zombie.path, "audio/characters/zombie-sorcerer-from-gutter-to-godhood-storm-unleashed.mp3");
  const old = {...catalog, tracks: catalog.tracks.filter(t => t.id !== zombie.id)};
  await syncMusicLibrary(old);
  const p = f.playlists.find(p => p.getFlag(ID,"musicCategory")==="characters");
  const existing = p.sounds.slice(); existing[0].volume = 0.39;
  assert.deepEqual(await music.sync(), {playlists:0, tracks:1});
  assert.equal(existing[0].volume, 0.39);
  assert.deepEqual(p.sounds.slice(0,existing.length), existing);
  assert.deepEqual(await music.sync(), {playlists:0, tracks:0});
  const s = p.sounds.find(s => s.getFlag(ID,"musicTrackId") === zombie.id);
  assert.equal(s.path,"modules/" + ID + "/" + zombie.path);
  assert.equal(s.playing,false);
  await music.play(zombie.id);
  assert.equal(s.playing,true);
});

test("loop release enables repeat once on original managed tracks, preserves custom settings and assets", async () => {
  const f = fixture();
  const old = {...catalog, tracks: catalog.tracks.map(({repeatRevision, ...t}) => ({...t, repeat:false}))};
  await syncMusicLibrary(old);
  const p = f.playlists.find(p => p.getFlag(ID,"musicCategory")==="characters");
  assert.equal(p.sounds.length, 4);
  const [a,b,c,d] = p.sounds;
  a.volume = .23;
  a.name = "Мой Абдул";
  b.path = "worlds/my-world/custom.mp3";
  b.volume = .17;
  const custom = f.doc({id:"custom", name:"Мой трек", path:a.path, repeat:false, playing:false});
  p.sounds.push(custom);
  assert.deepEqual(await music.sync(), {playlists:0,tracks:0});
  assert.equal(p.sounds.length, 5);
  for (const s of [a,c,d]) {
    assert.equal(s.repeat,true);
    assert.equal(s.getFlag(ID,"musicRepeatRevision"),1);
    assert.equal(s.playing,false);
  }
  assert.equal(a.volume,.23);
  assert.equal(a.name,"Мой Абдул");
  assert.equal(b.repeat,false);
  assert.equal(b.path,"worlds/my-world/custom.mp3");
  assert.equal(b.volume,.17);
  assert.equal(custom.repeat,false);
  a.repeat=false;
  await music.sync();
  assert.equal(a.repeat,false);
  assert.equal(c.repeat,true);
  assert.equal(p.sounds.length,5);
});

test("new loop tracks have repeat enabled immediately but future manual toggles are respected", async () => {
  const f = fixture();
  await music.sync();
  const p = f.playlists.find(p => p.getFlag(ID,"musicCategory")==="characters");
  assert.equal(p.sounds.length,4);
  for (const s of p.sounds) {
    assert.equal(s.repeat,true);
    assert.equal(s.getFlag(ID,"musicRepeatRevision"),1);
    assert.equal(s.playing,false);
  }
  p.sounds[1].repeat=false;
  await music.sync();
  assert.equal(p.sounds[1].repeat,false);
  const bad = structuredClone(catalog); bad.tracks[0].repeatRevision=0;
  assert.throws(() => validateMusicCatalog(bad),/Некорректный трек/);
});
