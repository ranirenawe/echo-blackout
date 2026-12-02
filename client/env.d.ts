/// <reference types="vite/client" />

// Hooks that exist only in development builds, used by automated playtests (see client/debug.ts).
interface Window {
  __autopilot?: boolean;
  __perf?: number[];
  __game?: () => unknown;
  __dbg?: Record<string, unknown>;
  __profile?: () => unknown;
}
