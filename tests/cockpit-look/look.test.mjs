import { test } from "node:test";
import assert from "node:assert/strict";
import { host } from "./host.mjs";
import { COLORS } from "../../mods/cockpit-look/model.js";

const { default: Look } = await import("../../mods/cockpit-look/main.js");
function mount() {
  const view = Object.assign(new Look(), { pending: new Map(), groups: [] });
  host.layout = { children: [{ id: "sidebar", background: "#12345680" }] };
  host.name = "original";
  const writes = [];
  host.read = () => JSON.stringify(host.layout);
  host.write = (path, text) => writes.push({ path, layout: JSON.parse(text) });
  const tasks = [];
  const cx = { spawn(fn) { tasks.push(fn(cx)); }, notify() {}, sleep: async () => {} };
  return { view, cx, writes, tasks };
}

test("rapid commands accumulate and commit once to the layout that was edited", async () => {
  const { view, cx, writes, tasks } = mount();
  view.command("more", cx);
  view.command("more", cx);
  view.command("prev", cx);
  assert.equal(view.preview({}).panels, 60);
  assert.equal(view.preview({}).wallpaper, "color:" + COLORS.at(-1).id);
  host.name = "main";
  assert.deepEqual(view.preview({}), {});
  await Promise.all(tasks);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].path, "/test/layouts/original.json");
  assert.equal(writes[0].layout.children[0].background, "#12345699");
});

test("a failed layout edit is visible and does not lose edits for the next layout", async () => {
  const { view, cx, writes, tasks } = mount();
  view.change({ text: 10 }, cx);
  host.name = "other";
  view.change({ panels: 60 }, cx);
  host.read = path => path.includes("original") ? null : JSON.stringify(host.layout);
  await Promise.all(tasks);
  assert.match(view.saveError, /original/);
  assert.equal(writes[0].path, "/test/layouts/other.json");
});
