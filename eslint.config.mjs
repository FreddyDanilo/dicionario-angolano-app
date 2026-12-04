import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";
import jsdoc from "eslint-plugin-jsdoc";
import unusedImports from "eslint-plugin-unused-imports";
import globals from "globals";

/**
 * Lint for the app source.
 *
 * Type information is required on purpose: the classes of bug that actually
 * cost money in production (an unhandled rejection, an `async` callback passed
 * where a `void` handler was expected) are invisible without the checker.
 *
 * Two tiers:
 * - `error`: at zero violations, so a regression fails the build;
 * - `warn`: known debt that must not grow.
 */
export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "build/**",
      "android/**",
      "ios/**",
      ".expo/**",
      ".npm-cache/**",
    ],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        ecmaVersion: 2022,
        sourceType: "module",
      },
      globals: {
        ...globals.node,
        __DEV__: "readonly",
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      "react-hooks": reactHooks,
      "unused-imports": unusedImports,
      jsdoc,
    },
    rules: {
      /** Dead imports and locals. */
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "error",
        { vars: "all", varsIgnorePattern: "^_", args: "none" },
      ],

      /** At zero: a dropped rejection is a silent failure. */
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/require-await": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",

      /** Known debt: must not grow. */
      "@typescript-eslint/no-explicit-any": "warn",

      /**
       * Every pressable animates through `SpringPressable`. The only plain
       * touchable left is the animated wrapper in `components/ui/brand.tsx`,
       * which has no `onPress` and is not a button.
       */
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react-native",
              importNames: ["TouchableOpacity"],
              message:
                "Use SpringPressable from components/ui/spring-pressable for press feedback.",
            },
          ],
        },
      ],

      ...reactHooks.configs.recommended.rules,

      /** Every exported symbol carries a JSDoc block. */
      "jsdoc/require-jsdoc": [
        "error",
        {
          publicOnly: true,
          require: { FunctionDeclaration: true },
          contexts: [
            "ExportNamedDeclaration > VariableDeclaration",
            "TSInterfaceDeclaration",
            "TSTypeAliasDeclaration",
          ],
        },
      ],
      "jsdoc/require-param": ["error", { checkDestructured: false }],
      "jsdoc/check-tag-names": "error",
    },
  },
  {
    files: ["**/*.js", "**/*.mjs"],
    ignores: ["eslint.config.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.node },
    },
  },
  {
    files: ["scripts/release.mjs", "scripts/release/**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.node },
    },
    plugins: {
      "unused-imports": unusedImports,
    },
    rules: {
      "no-undef": "error",
      "unused-imports/no-unused-imports": "error",
      "unused-imports/no-unused-vars": [
        "warn",
        { vars: "all", varsIgnorePattern: "^_", args: "after-used", argsIgnorePattern: "^_" },
      ],
    },
  },
];
