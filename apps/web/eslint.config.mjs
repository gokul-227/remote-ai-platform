import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The product UI came from a Figma Make export typed with `any` throughout.
    // It is fully linted; `any` is a warning here until API responses are typed.
    files: ["src/figma/**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-explicit-any": "warn" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".turbo/**",
    "dist/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local Cloudflare/OpenNext build output (untracked).
    ".open-next/**",
    ".wrangler/**",
  ]),
]);

export default eslintConfig;
