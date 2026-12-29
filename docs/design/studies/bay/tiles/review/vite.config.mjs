// Serves the review page with the web's own renderer. Started by check.py.
import { fileURLToPath } from "node:url";
const web = fileURLToPath(new URL("../../../../../../web", import.meta.url));
export default {
  root: fileURLToPath(new URL(".", import.meta.url)),
  cacheDir: process.env.REVIEW_CACHE,
  server: { fs: { strict: false }, hmr: false, watch: null },
  resolve: {
    alias: [
      { find: "@web", replacement: web },
      { find: /^three\/addons\/(.*)/, replacement: `${web}/node_modules/three/examples/jsm/$1` },
      { find: /^three$/, replacement: `${web}/node_modules/three/build/three.module.js` },
    ],
  },
};
