// @ts-check
import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: [".wrangler/", ".data/", "dist/", "coverage/", "node_modules/", "fixtures/**/*.json"] },
  {
    files: ["**/*.ts"],
    extends: [eslint.configs.recommended, tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        // Each directory's tsconfig.json owns its files; root config files use the Node project.
        projectService: { allowDefaultProject: ["*.ts"], defaultProject: "tools/tsconfig.json" },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Template literals with numbers are idiomatic in log/error messages.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: ["test/**/*.ts"],
    rules: {
      // Tests assert on JSON fixtures and use non-null assertions on known-present data.
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
  { files: ["eslint.config.js"], extends: [eslint.configs.recommended], languageOptions: { globals: globals.node } },
  // Hand-reviewed fixture generator: parsed for syntax only, no style rules (see .prettierignore).
  {
    files: ["fixtures/build.mjs", "fixtures/commute-*.mjs", "fixtures/live-*.mjs"],
    languageOptions: { globals: globals.node },
  },
);
