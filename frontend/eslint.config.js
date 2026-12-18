// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    // React Native Animated.Value instances are intentionally kept in refs and
    // read during render to build animated styles and interpolations.
    rules: { "react-hooks/refs": "off" },
  }
]);
