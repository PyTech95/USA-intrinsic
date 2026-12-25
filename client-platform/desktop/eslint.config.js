const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  js.configs.recommended,
  { files: ["src/**/*.js", "test/**/*.js", "eslint.config.js"], languageOptions: { sourceType: "commonjs", ecmaVersion: 2023, globals: { ...globals.node } } },
  // The page bridge runs inside the page; the start-up test passes small functions into the page.
  { files: ["src/preload.js", "test/smoke.test.js"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { ignores: ["dist/**", "node_modules/**"] },
];
