import { Color, Vector3 } from "three";
import { smoothstep } from "./random";

const DAY_SECONDS = 260;
const START = 0.12;

// Shared by the lights, the sky, the water and the lanterns. Updated once per frame.
export const daylight = {
  time: START,
  day: 1,
  night: 0,
  glow: 0,
  sun: new Vector3(0, 1, 0),
  light: new Vector3(0, 1, 0),
  lightColor: new Color(),
  lightIntensity: 1,
  top: new Color(),
  horizon: new Color(),
  ambient: new Color(),
};

const palette = {
  dayTop: new Color("#3f86d8"),
  dayHorizon: new Color("#b9d9ee"),
  nightTop: new Color("#070b1c"),
  nightHorizon: new Color("#1a2747"),
  dusk: new Color("#f0965a"),
  noonLight: new Color("#fff3dc"),
  duskLight: new Color("#ffa45e"),
  moonLight: new Color("#a3bbff"),
  nightAmbient: new Color("#6d80c4"),
  duskAmbient: new Color("#d9a58c"),
};

export function updateDaylight(delta: number) {
  const state = daylight;
  state.time = (state.time + delta / DAY_SECONDS) % 1;
  // Daytime takes 60% of the cycle.
  const phase =
    state.time < 0.6 ? (state.time / 0.6) * Math.PI : Math.PI + ((state.time - 0.6) / 0.4) * Math.PI;
  const height = Math.sin(phase);
  state.sun.set(Math.cos(phase) * 0.85, height, 0.45).normalize();

  state.day = smoothstep(-0.12, 0.28, height);
  state.night = 1 - smoothstep(-0.25, 0.1, height);
  state.glow = (1 - smoothstep(0.02, 0.42, Math.abs(height))) * smoothstep(-0.3, 0, height);

  const sunUp = height > 0;
  state.light.copy(state.sun);
  if (!sunUp) state.light.set(-state.sun.x, -state.sun.y, state.sun.z);
  const strength = smoothstep(0.02, 0.3, Math.abs(height));
  if (sunUp) {
    state.lightColor.copy(palette.duskLight).lerp(palette.noonLight, smoothstep(0.05, 0.5, height));
    state.lightIntensity = 3.4 * strength;
  } else {
    state.lightColor.copy(palette.moonLight);
    state.lightIntensity = 1.5 * strength;
  }
  state.top.copy(palette.nightTop).lerp(palette.dayTop, state.day);
  state.horizon
    .copy(palette.nightHorizon)
    .lerp(palette.dayHorizon, state.day)
    .lerp(palette.dusk, state.glow * 0.65);
  state.ambient
    .copy(palette.nightAmbient)
    .lerp(palette.dayHorizon, state.day)
    .lerp(palette.duskAmbient, state.glow * 0.7);
}
