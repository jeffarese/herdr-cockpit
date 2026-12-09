// Pure helpers for cockpit-look: reading and changing a layout's look, and naming wallpapers.
// No Herdr imports, so node can test it (test/model.test.mjs).

// The panels one opacity applies to, when the layout has them (the cockpit does).
export const PANEL_IDS = ["sidebar", "work", "sidebar-right"];
// Options an older cockpit declared for the same fields: they would win over what we write.
export const OLD_OPTIONS = ["wallpaper", "panels", "terminals"];
const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;
export const DEFAULT_TINT = "#0d0d15";

// Wallpapers that are colors rather than pictures. `solid` is the panels' own tint.
export const COLORS = [
  { id: "glass", label: "Frosted desktop", background: "#00000000" },
  { id: "solid", label: "Solid", background: null },
  { id: "midnight", label: "Midnight", background: { gradient: ["#232a52", "#07080f"], angle: 160 } },
  { id: "dusk", label: "Dusk", background: { gradient: ["#4a1d3f", "#0c0814"], angle: 160 } },
  { id: "ocean", label: "Ocean", background: { gradient: ["#0f4250", "#04090d"], angle: 160 } },
  { id: "forest", label: "Forest", background: { gradient: ["#1f3d2b", "#050a07"], angle: 160 } },
  { id: "ember", label: "Ember", background: { gradient: ["#5a2a14", "#0d0705"], angle: 160 } },
];

function walk(node, fn) {
  if (!node || typeof node !== "object") return;
  fn(node);
  for (const child of node.children ?? []) walk(child, fn);
}

export function panels(root) {
  const found = [];
  walk(root, (n) => PANEL_IDS.includes(n.id) && found.push(n));
  if (found.length) return found;
  return (root.children ?? []).filter((n) => typeof n.background === "string" && HEX.test(n.background));
}

// The block that shows the terminals (the shown tab).
export function terminalNode(root) {
  let hit = null;
  walk(root, (n) => {
    if (!hit && n.content && n.content.tab === "active") hit = n;
  });
  return hit;
}

export function tintOf(root) {
  for (const n of panels(root)) {
    const m = HEX.exec(n.background ?? "");
    if (m) return "#" + m[1].toLowerCase();
  }
  return DEFAULT_TINT;
}

export function alphaOf(color) {
  const m = HEX.exec(typeof color === "string" ? color : "");
  if (!m) return null;
  return m[2] ? parseInt(m[2], 16) / 255 : 1;
}

export const clampPct = (pct) => Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
export const withAlpha = (tint, pct) => tint + Math.round((clampPct(pct) / 100) * 255).toString(16).padStart(2, "0");

export function colorBackground(color, tint) {
  return color.background ?? tint;
}

// Which wallpaper a background is: "image:<path>", "color:<id>", or "other".
export function wallpaperKey(background, tint = DEFAULT_TINT) {
  if (background && typeof background === "object" && background.image) return "image:" + background.image;
  const json = JSON.stringify(background ?? null);
  for (const c of COLORS) if (JSON.stringify(colorBackground(c, tint)) === json) return "color:" + c.id;
  return "other";
}

export function readLook(root) {
  if (!root || typeof root !== "object") return null;
  const tint = tintOf(root);
  const panel = panels(root)[0];
  const term = terminalNode(root);
  return {
    tint,
    panels: Math.round((alphaOf(panel?.background) ?? 1) * 100),
    text: Math.round((alphaOf(term?.background) ?? 0) * 100),
    wallpaper: wallpaperKey(root.background, tint),
    hasPanels: Boolean(panel),
    hasTerminals: Boolean(term),
  };
}

// Changes the layout in place. change: { panels?: 0..100, text?: 0..100, wallpaper?: key }.
export function applyLook(root, change) {
  const tint = tintOf(root);
  if (root.options && typeof root.options === "object") {
    for (const key of OLD_OPTIONS) delete root.options[key];
    if (!Object.keys(root.options).length) delete root.options;
  }
  if (change.panels != null) {
    const color = withAlpha(tint, change.panels);
    for (const n of panels(root)) n.background = color;
    // The window's own divider shows between the panels: the same color keeps them one surface.
    if (root.divider && typeof root.divider === "object" && HEX.test(root.divider.color ?? "")) root.divider.color = color;
  }
  if (change.text != null) {
    const term = terminalNode(root);
    if (term) term.background = clampPct(change.text) === 0 ? "#00000000" : withAlpha(tint, change.text);
  }
  if (change.wallpaper) {
    const key = change.wallpaper;
    if (key.startsWith("image:")) root.background = { image: key.slice(6), fit: "cover" };
    else if (key.startsWith("color:")) {
      const color = COLORS.find((c) => c.id === key.slice(6));
      if (color) root.background = colorBackground(color, tint);
    }
    // Frosted desktop needs blur; with an opaque picture on top it shows nothing.
    root.window_blur = true;
  }
  return root;
}

export const IMAGE_RE = /\.(jpe?g|png|webp)$/i;

// "1-sunset-lake.png" -> "Sunset lake"
export function prettyName(file) {
  const base = String(file).split("/").pop().replace(IMAGE_RE, "").replace(/^\d+[-_ .]*/, "");
  const words = base.replace(/[-_]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : String(file);
}

// "tokyo-night" -> "Tokyo Night"
export const prettyTheme = (slug) => String(slug).split(/[-_]+/).map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");

// Lines of "<path under backgrounds/>\t<thumbnail path or empty>" -> groups for the gallery.
// Pictures right in backgrounds/ are yours; backgrounds/omarchy/<theme>/ are Omarchy's.
export function groupPictures(lines) {
  const groups = new Map();
  const add = (id, title, item) => {
    if (!groups.has(id)) groups.set(id, { id, title, items: [] });
    groups.get(id).items.push(item);
  };
  for (const line of lines) {
    const [rel, thumb = ""] = line.split("\t");
    if (!rel || !IMAGE_RE.test(rel) || rel.split("/").some((p) => p.startsWith("."))) continue;
    const parts = rel.split("/");
    const item = { path: "backgrounds/" + rel, thumb: thumb ? "backgrounds/" + thumb : null, label: prettyName(rel), note: null };
    if (parts.length === 1) add("mine", "Your pictures", item);
    else if (parts[0] === "omarchy" && parts.length >= 3) add("omarchy", "Omarchy", { ...item, note: prettyTheme(parts[1]) });
    else add(parts.slice(0, -1).join("/"), parts.slice(0, -1).map(prettyTheme).join(" · "), item);
  }
  for (const g of groups.values()) g.items.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  const list = [...groups.values()];
  const rank = (g) => (g.id === "mine" ? 0 : g.id === "omarchy" ? 2 : 1);
  return list.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

// A file name for a picture added from elsewhere that doesn't replace one already there.
export function freeName(name, taken) {
  const clean = String(name).split(/[\\/]/).pop().replace(/[^\w.-]+/g, "-");
  if (!taken.has(clean)) return clean;
  const dot = clean.lastIndexOf(".");
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  for (let i = 2; ; i++) if (!taken.has(`${stem}-${i}${ext}`)) return `${stem}-${i}${ext}`;
}
