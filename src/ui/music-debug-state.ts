/**
 * State for the dev music debug panel. The app binds the conductor's controls
 * here; the panel reads `view()` a few times a second and writes settings and
 * forces through signals. Settings persist (versioned localStorage key); forces
 * are session-only so a forced context can never outlive the test.
 */
import { effect, signal } from '@preact/signals';
import {
  migrateMusicDebugSettings,
  MUSIC_DEBUG_SETTINGS_VERSION,
  NO_FORCE,
  type MusicDebugSettings,
  type MusicDebugView,
  type MusicForce,
} from '../core/music/debug-view';
import { loadPersisted, savePersisted } from './debug-panel/persist';

export interface MusicDebugActions {
  view(): MusicDebugView | null;
  configure(settings: MusicDebugSettings): void;
  setForce(force: MusicForce): void;
  restart(): void;
  skip(): void;
  seam(leadSec?: number): void;
}

export const MUSIC_DEBUG_KEY = 'tb-music-debug';
const SETTINGS_KEY = `${MUSIC_DEBUG_KEY}:settings:v${MUSIC_DEBUG_SETTINGS_VERSION}`;
const OPEN_KEY = `${MUSIC_DEBUG_KEY}:open:v1`;

export const musicDebugSettings = signal<MusicDebugSettings>(
  loadPersisted(SETTINGS_KEY, migrateMusicDebugSettings),
);
export const musicForce = signal<MusicForce>({ ...NO_FORCE });
export const musicDebugOpen = signal<boolean>(
  loadPersisted(OPEN_KEY, (saved) => saved === true) ||
    /[?&]music-debug\b/.test(globalThis.location?.search ?? ''),
);

let actions: MusicDebugActions | null = null;

export function musicDebugActions(): MusicDebugActions | null {
  return actions;
}

/** App wiring (dev only). Pushes the saved settings to the conductor straight away. */
export function bindMusicDebug(next: MusicDebugActions): void {
  actions = next;
  next.configure(musicDebugSettings.value);
  next.setForce(musicForce.value);
}

effect(() => {
  const value = musicDebugSettings.value;
  savePersisted(SETTINGS_KEY, value);
  actions?.configure(value);
});

effect(() => {
  const value = musicForce.value;
  actions?.setForce(value);
});

effect(() => savePersisted(OPEN_KEY, musicDebugOpen.value));

export function patchMusicSettings(patch: Partial<MusicDebugSettings>): void {
  musicDebugSettings.value = { ...musicDebugSettings.value, ...patch };
}
