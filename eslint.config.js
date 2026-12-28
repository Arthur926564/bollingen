import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// React calls what an effect returns when it ends. `scrollTo` returns a promise since Edge 150, and
// nothing in WebKit: the page broke on Windows only.
const EFFECT_IN_BRACES = {
  selector:
    "CallExpression[callee.name=/^use(Layout)?Effect$/] > ArrowFunctionExpression[body.type=/^(Call|Chain|Await|Logical|Conditional)Expression$/]",
  message: "Give the effect a body in braces, so it returns only a clean-up.",
};

export default tseslint.config(
  {
    ignores: [
      "dist",
      "target",
      "src-tauri",
      "src/bindings",
      ".devroot",
      "node_modules",
      "packaging/arch/src",
      "packaging/arch/pkg",
      "artifacts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // All IPC goes through src/lib so views stay testable and logic-free.
    files: ["src/views/**", "src/components/**", "src/App.tsx", "src/Mini.tsx"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["@tauri-apps/*"] }],
    },
  },
  {
    // Shortcuts are bound from the table in src/lib/shortcuts.ts, which the help lists.
    files: ["src/views/**", "src/components/**", "src/App.tsx", "src/Mini.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'][value.value='checkbox']",
          message: "Use components/Checkbox: React can drop a click on a plain controlled one.",
        },
        {
          selector:
            "CallExpression[callee.property.name='addEventListener'][arguments.0.value='keydown']",
          message: "Bind shortcuts with useShortcuts (src/lib/shortcuts.ts).",
        },
        EFFECT_IN_BRACES,
      ],
    },
  },
  { files: ["src/lib/**"], rules: { "no-restricted-syntax": ["error", EFFECT_IN_BRACES] } },
  { files: ["site/**"], languageOptions: { globals: globals.browser } },
  { files: ["e2e/**", "scripts/**", "*.config.*"], languageOptions: { globals: globals.node } },
);
