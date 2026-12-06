// @ts-check
// ESLint flat config. Type-aware typescript-eslint (strict + stylistic) for
// src/**/*.ts; Astro components get eslint-plugin-astro plus the strict
// jsx-a11y rules (via the eslint-community fork that supports ESLint 10).
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import astro from "eslint-plugin-astro";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "dist/",
    ".astro/",
    ".wrangler/",
    "public/",
    "brand/",
    "test-results/",
    "playwright-report/",
    "blob-report/",
  ]),
  js.configs.recommended,
  tseslint.configs.strict,
  tseslint.configs.stylistic,
  {
    files: ["src/**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Numbers in template literals are how every time string is built.
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    // The engine mirrors the Swift and Kotlin implementations, where `!`
    // states an invariant the golden fixtures pin (with noUncheckedIndexedAccess
    // on). Tests use `!` on fixture data they then assert. Browser code may not.
    files: ["src/lib/engine/**/*.ts", "test/**/*.ts", "e2e/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  astro.configs["flat/recommended"],
  astro.configs["flat/jsx-a11y-strict"],
  {
    files: ["src/**/*.{ts,astro}"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["e2e/**/*.ts", "test/**/*.ts", "scripts/**/*.mjs", "*.config.{js,mjs,ts}"],
    languageOptions: { globals: globals.node },
  },
);
