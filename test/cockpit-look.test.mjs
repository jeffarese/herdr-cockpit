import { test } from "node:test";
import assert from "node:assert/strict";
import { applyLook, freeName, groupPictures, prettyName, readLook, wallpaperKey } from "../mods/cockpit-look/model.js";

const cockpit = () => ({
  id: "root", type: "row",
  options: { wallpaper: {}, panels: {}, terminals: {} },
  background: { image: "backgrounds/liftoff.jpg", fit: "cover" },
  divider: { width: 1, color: "#0d0d15e6", hover: "accent" },
  children: [
    { id: "sidebar", type: "column", background: "#0d0d15e6", children: [] },
    { id: "work", type: "column", background: "#0d0d15e6", children: [{ id: "main", type: "block", content: { tab: "active" }, background: "#00000000" }] },
    { id: "sidebar-right", type: "column", background: "#0d0d15e6", children: [] },
  ],
});

test("reads the look", () => {
  assert.deepEqual(readLook(cockpit()), { tint: "#0d0d15", panels: 90, text: 0, wallpaper: "image:backgrounds/liftoff.jpg", hasPanels: true, hasTerminals: true });
});

test("one opacity for every panel and the divider, to the percent", () => {
  const l = applyLook(cockpit(), { panels: 37 });
  const c = "#0d0d155e";
  assert.deepEqual([l.children[0].background, l.children[1].background, l.children[2].background, l.divider.color], [c, c, c, c]);
  assert.equal(readLook(l).panels, 37);
  assert.equal(l.options, undefined, "the old options would override what we write");
});

test("terminal backdrop and wallpapers", () => {
  const l = applyLook(cockpit(), { text: 0 });
  assert.equal(l.children[1].children[0].background, "#00000000");
  applyLook(l, { text: 50, wallpaper: "color:midnight" });
  assert.equal(l.children[1].children[0].background, "#0d0d1580");
  assert.equal(wallpaperKey(l.background), "color:midnight");
  assert.equal(l.window_blur, true);
  applyLook(l, { wallpaper: "color:solid" });
  assert.equal(l.background, "#0d0d15");
  applyLook(l, { wallpaper: "image:backgrounds/omarchy/nord/1-city-view.png" });
  assert.deepEqual(l.background, { image: "backgrounds/omarchy/nord/1-city-view.png", fit: "cover" });
});

test("groups and names pictures", () => {
  const g = groupPictures(["liftoff.jpg\t.thumbs/liftoff.jpg.jpg", "omarchy/tokyo-night/1-sunset-lake.png\t", "omarchy/nord/10-b.jpg\t", "omarchy/nord/2-a.jpg\t", ".thumbs/x.jpg\t", "notes.txt\t"]);
  assert.deepEqual(g.map((x) => x.title), ["Your pictures", "Omarchy"]);
  assert.deepEqual(g[0].items[0], { path: "backgrounds/liftoff.jpg", thumb: "backgrounds/.thumbs/liftoff.jpg.jpg", label: "Liftoff", note: null });
  assert.deepEqual(g[1].items.map((i) => i.label + "/" + i.note), ["A/Nord", "B/Nord", "Sunset lake/Tokyo Night"]);
  assert.equal(prettyName("01-united-in-severance.jpg"), "United in severance");
  assert.equal(freeName("/x/My Photo.jpg", new Set(["My-Photo.jpg"])), "My-Photo-2.jpg");
});
