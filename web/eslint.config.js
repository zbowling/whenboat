// @ts-check
// ESLint flat config. Type-aware typescript-eslint (strict + stylistic) for
// src/**/*.ts and site/**/*.{ts,tsx}; Astro components get eslint-plugin-astro
// plus the strict jsx-a11y rules (via the eslint-community fork that supports
// ESLint 10); the site's React island gets jsx-a11y strict and react-hooks.
import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import astro from "eslint-plugin-astro";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "dist/",
    "dist-site/",
    "playwright-report-site/",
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
    // whenboat.com (astro.site.config.mjs): its own tsconfig, React JSX.
    files: ["site/**/*.{ts,tsx}"],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: ["site/**/*.tsx"],
    ...jsxA11y.configs.strict,
  },
  {
    files: ["site/**/*.tsx"],
    ...reactHooks.configs.flat["recommended-latest"],
  },
  {
    // The engine mirrors the Swift and Kotlin implementations, where `!`
    // states an invariant the golden fixtures pin (with noUncheckedIndexedAccess
    // on). Tests use `!` on fixture data they then assert. Browser code may not.
    files: ["src/lib/engine/**/*.ts", "test/**/*.ts", "e2e/**/*.ts", "site/test/**/*.ts", "site/e2e/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  astro.configs["flat/recommended"],
  astro.configs["flat/jsx-a11y-strict"],
  {
    files: ["src/**/*.{ts,astro}", "site/**/*.{ts,tsx,astro}"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: [
      "e2e/**/*.ts",
      "test/**/*.ts",
      "scripts/**/*.mjs",
      "*.config.{js,mjs,ts}",
      "site/e2e/**/*.ts",
      "site/test/**/*.ts",
      "site/scripts/**/*.mjs",
      "site/lib/snapshot-node.ts",
      "site/playwright.config.ts",
    ],
    languageOptions: { globals: globals.node },
  },
);
