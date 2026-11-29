/**
 * Compile-time build flavor. Vite `define` replaces these identifiers.
 * `npm run dev` and `build:dev` are dev. `npm run build` and `build:demo` are demo.
 */
declare const IS_DEV: boolean;
declare const IS_DEMO: boolean;
