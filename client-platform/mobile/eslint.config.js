// Lint rules: Expo's recommended set.
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", "dist-web/*", ".expo/*", ".expo-export-check/*", "src/api-types.ts", "ios/*", "android/*"] },
]);
