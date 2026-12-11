// cockpit-look: the window's look in one place. A gallery of wallpapers (your pictures,
// Omarchy's, a few colors) and two sliders: how opaque the panels are, and how dark the area
// behind terminal text is. Everything applies at once, to the shown layout's file, so the
// layout carries its look (and herdr-mod-sync takes it to your other Macs).
//
// Opens as a window (no dimming), so you see the change behind it: mod.open:cockpit-look,
// ⌥⌘W in the cockpit, or "Look" in the command palette.

import { View, div, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, SliderState, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { appHome, checking, closeOverlay, exec, layout, nextCommand, notify, pickFiles, props, readTextFile, shared, theme, window as herdrWindow, writeTextFile } from "herdr";
import { COLORS, applyLook, colorBackground, freeName, groupPictures, readLook } from "./model.js";

const TILE_W = 176;
const TILE_H = 110;
// Colors are a quick pick: smaller, all in one row.
const SWATCH_W = 120;
const SWATCH_H = 75;
const SHIPPED = ["main", "terminals", "win98"];
const stop = (_e, cx) => cx.stop_propagation();
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
const sep = (p) => (p.includes("\\") ? "\\" : "/");

export default class Look extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.groups = [];
    this.status = "Looking for pictures…";
    this.busy = null; // "omarchy" | "add" | null
    this.pending = new Map(); // edits belong to the layout that was open at the time
    this.saving = null;
    this.saveError = null;
    this.flushing = false;
    this.dragging = false;
    const look = readLook(layout()) ?? { panels: 90, text: 0 };
    this.panels = SliderState.new({ min: 0, max: 100, step: 1, value: look.panels });
    this.text = SliderState.new({ min: 0, max: 100, step: 1, value: look.text });
    for (const [state, key] of [[this.panels, "panels"], [this.text, "text"]]) {
      state.on("change", (v, cx) => {
        this.dragging = true;
        this.change({ [key]: Number(v) }, cx);
      });
      state.on("release", (v, cx) => {
        this.dragging = false;
        this.change({ [key]: Number(v) }, cx);
      });
    }
    if (!checking()) {
      this.refresh(cx, { thumbs: true });
      // While the window is open: cockpit-look.next / .prev (wallpaper), .more / .less (panels ±5%).
      cx.spawn(async (cx) => {
        for (;;) this.command(await nextCommand(), cx);
      });
    }
  }

  command(name, cx) {
    const current = readLook(layout());
    if (!current) return;
    const look = this.preview(current);
    if (name === "more" || name === "less") {
      this.change({ panels: Math.max(0, Math.min(100, look.panels + (name === "more" ? 5 : -5))) }, cx);
    } else if (name === "next" || name === "prev") {
      const keys = [...COLORS.map((c) => "color:" + c.id), ...this.groups.flatMap((g) => g.items.map((i) => "image:" + i.path))];
      const index = keys.indexOf(look.wallpaper);
      const at = index < 0 && name === "prev" ? 0 : index;
      this.change({ wallpaper: keys[(at + (name === "next" ? 1 : keys.length - 1)) % keys.length] }, cx);
    }
  }

  home() {
    return appHome();
  }

  backgrounds() {
    const home = this.home();
    return home + sep(home) + "backgrounds";
  }

  windows() {
    return herdrWindow()?.platform === "windows";
  }

  // The pictures under backgrounds/, then (macOS, Linux) their thumbnails, made once.
  refresh(cx, { thumbs = false } = {}) {
    cx.spawn(async (cx) => {
      try {
        await exec(this.windows() ? "cmd" : "mkdir", this.windows() ? ["/c", "if not exist \"" + this.backgrounds() + "\" mkdir \"" + this.backgrounds() + "\""] : ["-p", this.backgrounds()]);
        this.groups = groupPictures(await this.list());
        this.status = null;
        cx.notify();
        if (thumbs && !this.windows() && this.groups.some((g) => g.items.some((i) => !i.thumb))) {
          this.status = "Making previews…";
          cx.notify();
          await exec("sh", [this.script(), "thumbs", this.backgrounds()], { timeout: 300000 });
          this.groups = groupPictures(await this.list());
          this.status = null;
          cx.notify();
        }
      } catch (e) {
        this.status = "Couldn't read the pictures: " + String(e?.message ?? e);
        cx.notify();
      }
    });
  }

  script() {
    return [this.home(), "mods", "cockpit-look", "look.sh"].join(sep(this.home()));
  }

  async list() {
    if (this.windows()) {
      const root = this.backgrounds();
      const ps = "Get-ChildItem -LiteralPath '" + root.replace(/'/g, "''") + "' -Recurse -File -Include *.jpg,*.jpeg,*.png,*.webp | ForEach-Object { $_.FullName }";
      const r = await exec("powershell", ["-NoProfile", "-Command", ps]);
      return r.stdout.split(/\r?\n/).filter(Boolean).map((p) => p.slice(root.length + 1).replace(/\\/g, "/") + "\t");
    }
    const r = await exec("sh", [this.script(), "list", this.backgrounds()]);
    if (r.code !== 0) throw new Error(r.stderr || "look.sh list failed");
    return r.stdout.split("\n").filter(Boolean);
  }

  layoutName() {
    const name = shared("layout");
    return typeof name === "string" && name ? name : "cockpit";
  }

  editable() {
    return !SHIPPED.includes(this.layoutName());
  }

  preview(look) {
    const name = this.layoutName();
    return { ...look, ...(this.saving?.name === name ? this.saving.change : {}), ...this.pending.get(name) };
  }

  // Remember the newest change and write it soon: a slider sends many while it moves.
  change(next, cx) {
    if (!this.editable()) return;
    const name = this.layoutName();
    this.saveError = null;
    this.pending.set(name, { ...this.pending.get(name), ...next });
    cx.notify();
    if (this.flushing) return;
    this.flushing = true;
    cx.spawn(async (cx) => {
      try {
        while (this.pending.size) {
          await cx.sleep(90);
          const [name, change] = this.pending.entries().next().value;
          this.pending.delete(name);
          this.saving = { name, change };
          try {
            await this.write(name, change);
          } catch (e) {
            this.saveError = `Couldn’t save ${name} · ${e?.message ?? e}`;
          } finally {
            this.saving = null;
          }
        }
      } finally {
        this.flushing = false;
        cx.notify();
      }
    });
  }

  async write(name, change) {
    const file = [this.home(), "layouts", name + ".json"].join(sep(this.home()));
    let last = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = await readTextFile(file);
      if (raw == null) throw new Error("No layout file at " + file);
      const tree = applyLook(JSON.parse(raw), change);
      try {
        await writeTextFile(file, JSON.stringify(tree, null, 2) + "\n", raw);
        return;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  }

  fetchOmarchy(cx) {
    if (this.busy) return;
    this.busy = "omarchy";
    this.status = "Downloading Omarchy's wallpapers (about 110 MB)…";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("sh", [this.script(), "omarchy", this.backgrounds()], { timeout: 600000 });
        if (r.code !== 0) throw new Error(r.stderr.trim() || "download failed");
      } catch (e) {
        notify({ title: "Couldn't download Omarchy's wallpapers", body: String(e?.message ?? e), level: "error" });
      } finally {
        this.busy = null;
        this.refresh(cx, { thumbs: true });
      }
    });
  }

  addPictures(cx) {
    if (this.busy) return;
    cx.spawn(async (cx) => {
      const files = await pickFiles({ prompt: "Add", multiple: true }).catch(() => null);
      if (!files?.length) return;
      this.busy = "add";
      cx.notify();
      try {
        const taken = new Set((this.groups.find((g) => g.id === "mine")?.items ?? []).map((i) => i.path.split("/").pop()));
        let first = null;
        for (const src of files) {
          const name = freeName(src, taken);
          taken.add(name);
          const dest = this.backgrounds() + sep(this.backgrounds()) + name;
          const r = this.windows() ? await exec("cmd", ["/c", "copy", "/y", src, dest]) : await exec("cp", [src, dest]);
          if (r.code !== 0) throw new Error(r.stderr || "copy failed");
          first ??= "image:backgrounds/" + name;
        }
        if (first) this.change({ wallpaper: first }, cx);
      } catch (e) {
        notify({ title: "Couldn't add the picture", body: String(e?.message ?? e), level: "error" });
      } finally {
        this.busy = null;
        this.refresh(cx, { thumbs: true });
      }
    });
  }

  dismiss() {
    closeOverlay(props()?.overlay);
  }

  // ---- view

  render() {
    const t = theme();
    const look = readLook(layout()) ?? { panels: 90, text: 0, wallpaper: "other", tint: "#0d0d15" };
    const shown = this.preview(look);
    // Follow the file (another Mac, an undo) except while a slider is held.
    if (!this.dragging && !this.flushing) {
      if (Math.round(Number(this.panels.value())) !== look.panels) this.panels.set_value(look.panels);
      if (Math.round(Number(this.text.value())) !== look.text) this.text.set_value(look.text);
    }
    const hasOmarchy = this.groups.some((g) => g.id === "omarchy");
    return v_flex()
      .id("look")
      .size_full()
      .bg(t.popover)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((e) => {
        if (e.key === "escape") this.dismiss();
      })
      .child(this.header(t))
      .when(!this.editable(), (el) =>
        el.child(div().px(18).pb(10).text_size(12.5).text_color(t.blocked).child("The shown layout is one of Herdr's own: switch to the cockpit (⇧⌘L) to change its look.")),
      )
      .child(this.sliders(t, shown))
      .child(
        v_flex()
          .id("look-scroll")
          .flex_1()
          .min_h_0()
          .overflow_y_scroll()
          .on_mouse_down("left", stop)
          .px(18)
          .pb(18)
          .gap(16)
          .child(this.section(t, "Colors", COLORS.map((c) => this.colorTile(t, c, look, shown))))
          .child(
            this.section(t, "Your pictures", [
              ...(this.groups.find((g) => g.id === "mine")?.items ?? []).map((i) => this.pictureTile(t, i, shown)),
              this.actionTile(t, "add", "+", this.busy === "add" ? "Adding…" : "Add picture…", (cx) => this.addPictures(cx)),
            ]),
          )
          .children(this.groups.filter((g) => g.id !== "mine").map((g) => this.section(t, g.title, g.items.map((i) => this.pictureTile(t, i, shown)))))
          .when(!hasOmarchy && !this.windows(), (el) =>
            el.child(
              this.section(t, "Omarchy", [
                this.actionTile(t, "omarchy", "↓", this.busy === "omarchy" ? "Downloading…" : "Get Omarchy's wallpapers", (cx) => this.fetchOmarchy(cx)),
              ]),
            ),
          ),
      );
  }

  header(t) {
    return h_flex()
      .w_full()
      .h(48)
      .px(18)
      .items_center()
      .gap(10)
      .child(div().text_size(15).font_semibold().child("Look"))
      .child(div().flex_1().min_w_0().truncate().text_size(12).text_color(t.dim).child(this.saveError ?? this.status ?? (this.editable() ? this.layoutName() + " layout" : "")))
      .child(
        h_flex()
          .id("look-close")
          .size(26)
          .rounded(6)
          .items_center()
          .justify_center()
          .cursor_pointer()
          .text_size(15)
          .text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", stop)
          .on_click(() => this.dismiss())
          .tooltip("Close (Esc)")
          .child("×"),
      );
  }

  sliders(t, shown) {
    const row = (id, label, hint, state, value, enabled) =>
      h_flex()
        .w_full()
        .gap(14)
        .items_center()
        .child(
          v_flex()
            .w(170)
            .flex_none()
            .child(div().text_size(13).font_medium().child(label))
            .child(div().text_size(11.5).text_color(t.dim).child(hint)),
        )
        .child(
          // A press on the slider mustn't drag the window: the wrapper stops it.
          h_flex().flex_1().on_mouse_down("left", stop).child(Slider.new(state)
            .flex_1()
            .child(
              SliderTrack.new(state)
                .flex()
                .items_center()
                .h(20)
                .w_full()
                .when(enabled, (el) => el.cursor_pointer())
                .child(
                  SliderIndicator.new(state)
                    .relative()
                    .w_full()
                    .h(4)
                    .rounded(2)
                    .bg(t.border)
                    .range_style((fill) => fill.rounded(2).bg(enabled ? t.accent : t.dim))
                    .child(SliderThumb.new(state).id(id + "-thumb").size(16).rounded(8).bg(t.foreground).ml(-8).mt(-6)),
                ),
            )),
        )
        .child(div().w(44).flex_none().text_right().text_size(13).font_medium().child(Math.round(value) + "%"));
    return v_flex()
      .mx(18)
      .mb(14)
      .p(14)
      .gap(12)
      .rounded(10)
      .bg(t.raised)
      .border_1()
      .border_color(t.border)
      .child(row("look-panels", "Panels", "Every panel, one opacity", this.panels, shown.panels, this.editable()))
      .child(row("look-text", "Behind the text", "Darkens the terminal area", this.text, shown.text, this.editable()));
  }

  section(t, title, tiles) {
    return v_flex()
      .gap(8)
      .child(div().text_size(12.5).font_semibold().text_color(t.muted).child(title))
      .child(h_flex().flex_wrap().gap(10).children(tiles));
  }

  frame(t, id, selected, label, body, onClick, w = TILE_W, h = TILE_H, note = null) {
    return v_flex()
      .id(id)
      .w(w)
      .gap(5)
      .cursor_pointer()
      .on_mouse_down("left", stop)
      .on_click((_e, cx) => onClick(cx))
      .child(
        div()
          .relative()
          .w(w)
          .h(h)
          .rounded(8)
          .overflow_hidden()
          .border_2()
          .border_color(selected ? t.accent : "#00000000")
          .hover((s) => s.border_color(selected ? t.accent : t.border))
          .child(body),
      )
      .child(div().w_full().truncate().text_size(11.5).text_color(selected ? t.foreground : t.muted).child(label))
      .when(Boolean(note), (el) => el.child(div().w_full().mt(-4).truncate().text_size(10.5).text_color(t.dim).child(note)));
  }

  pictureTile(t, item, shown) {
    const key = "image:" + item.path;
    const body = item.thumb
      ? image(item.thumb).w(TILE_W - 4).h(TILE_H - 4)
      : this.windows()
        ? image(item.path).w(TILE_W - 4).h(TILE_H - 4)
        : div().size_full().bg(t.surface).flex().items_center().justify_center().text_size(11).text_color(t.dim).child("…");
    return this.frame(t, "pic-" + item.path, shown.wallpaper === key, item.label, body, (cx) => this.change({ wallpaper: key }, cx), TILE_W, TILE_H, item.note);
  }

  colorTile(t, color, look, shown) {
    const key = "color:" + color.id;
    const bg = colorBackground(color, look.tint);
    let body;
    if (bg && typeof bg === "object" && bg.gradient) {
      body = div().relative().size_full().child(globalThis.window.paint_path(RECT(), Background.linear_gradient(bg.angle ?? 160, bg.gradient[0], bg.gradient[1])).absolute().top(0).left(0).size_full());
    } else if (color.id === "glass") {
      body = div().size_full().bg(t.surface).flex().items_center().justify_center().text_size(10.5).text_color(t.dim).child("desktop, blurred");
    } else {
      body = div().size_full().bg(String(bg).slice(0, 7));
    }
    return this.frame(t, "color-" + color.id, shown.wallpaper === key, color.label, body, (cx) => this.change({ wallpaper: key }, cx), SWATCH_W, SWATCH_H);
  }

  actionTile(t, id, glyph, label, onClick) {
    const body = v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .gap(4)
      .bg(t.surface)
      .child(div().text_size(22).text_color(t.muted).child(glyph))
      .child(div().text_size(11.5).text_color(t.muted).child(label));
    return this.frame(t, "action-" + id, false, "", body, onClick);
  }
}
