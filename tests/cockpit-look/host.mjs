// Use deterministic reads. Tests never invoke a device, the network or Herdr.
import { registerHooks } from "node:module";
export const host = { visible: true, machines: [], exec: async () => { throw new Error("Unexpected exec"); } };
registerHooks({
  resolve(specifier, context, next) {
    if (["gpui-kit", "gpui-base", "herdr"].includes(specifier)) return { url: import.meta.url, shortCircuit: true };
    return next(specifier, context);
  },
});
export class View {}
export const window = () => ({ visible: host.visible });
export const machines = () => host.machines;
export const exec = (...args) => host.exec(...args);
export const layout = () => host.layout;
export const shared = () => host.name;
export const appHome = () => "/test";
export const readTextFile = async path => host.read(path);
export const writeTextFile = async (...args) => host.write(...args);
export const props = () => ({});
export const checking = () => false;
const unused = () => { throw new Error("Unexpected UI call"); };
export {
  unused as div, unused as svg, unused as image, unused as PathBuilder, unused as Background,
  unused as Slider, unused as SliderState, unused as SliderTrack, unused as SliderIndicator, unused as SliderThumb,
  unused as h_flex, unused as v_flex, unused as theme, unused as settings, unused as run,
  unused as openOverlay, unused as closeOverlay, unused as nextCommand, unused as notify,
  unused as pickFiles, unused as home, unused as watchFolder,
};
