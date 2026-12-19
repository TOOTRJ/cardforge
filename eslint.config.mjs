import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // ONE Link (components/ui/link.tsx): next/link fetches every link that
  // comes into view, which was 60% of production's requests (2026-12).
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...["next/link", "next/link.js"].map((name) => ({
              name,
              message:
                'Import Link from "@/components/ui/link": it prefetches on hover, focus or touch, not on sight.',
            })),
            {
              name: "next/form",
              message: "It prefetches its target on sight, like next/link. Use a plain <form>.",
            },
          ],
        },
      ],
    },
  },
  { files: ["components/ui/link.tsx"], rules: { "no-restricted-imports": "off" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Claude Code worktrees hold full stale snapshots of the repo (gitignored);
    // linting them double-counts every file and floods the report with
    // thousands of phantom problems. Coverage output is generated, not source.
    ".claude/**",
    "coverage/**",
  ]),
]);

export default eslintConfig;
