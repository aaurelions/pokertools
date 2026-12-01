import { defineConfig } from "tsup";

// A single build with two entries so the /react bundle shares chunks with the
// root bundle instead of inlining its own copies of PokerSocket, PokerClient
// and PokerSDKError (which would break `instanceof` across entrypoints).
export default defineConfig({
  entry: {
    index: "src/index.ts",
    "react/index": "src/react/index.tsx",
  },
  outDir: "dist",
  format: ["cjs", "esm"],
  dts: true,
  // The build script removes dist once before tsup starts.
  clean: false,
  sourcemap: true,
  treeshake: true,
  splitting: true,
  minify: false,
  external: ["react", "@pokertools/types"],
  esbuildOptions(options) {
    options.jsx = "automatic";
  },
});
