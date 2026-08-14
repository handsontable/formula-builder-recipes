import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const hyperformulaCjs = require.resolve("hyperformula");

export default {
  name: "hyperformula-cjs-alias",
  setup(build) {
    build.onResolve({ filter: /^hyperformula$/ }, () => ({ path: hyperformulaCjs }));
  },
};
