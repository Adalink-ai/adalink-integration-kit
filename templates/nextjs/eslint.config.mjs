import next from "eslint-config-next/core-web-vitals";
import tseslint from "typescript-eslint";

const ASTRYX = {
  group: ["@astryxdesign/*", "@astryxdesign/**"],
  message: "Importe os componentes por @/components/ui.",
};
const GENERATED = {
  group: ["**/generated/prisma/**", "@prisma/*"],
  message: "O banco só é acessado por withTenant, em src/kernel/db.ts.",
};
const OTHER_MODULE = {
  group: ["@/modules/**", "../../**"],
  message: "Um módulo não importa outro nem sai da própria pasta: use uma porta ou a fila de saída.",
};
const IO = {
  group: [
    "**/infrastructure/**",
    "@/server/**",
    "@/worker/**",
    "@/app/**",
    "@/components/**",
    "next",
    "next/**",
    "node:*",
  ],
  message: "Domínio e aplicação não conhecem infraestrutura: declare uma porta em application/ports.ts.",
};
// Tipos podem vir daqui (AuditTrail, por exemplo); o que executa entra por porta.
const KERNEL_IO = {
  group: ["@/kernel/db", "@/kernel/env", "@/kernel/logger", "@/kernel/outbox", "@/kernel/audit", "@/kernel/delivery-*"],
  allowTypeImports: true,
  message: "Efeito entra por porta: importe só o tipo.",
};
const SDK = { group: ["@adaflow/*"], message: "O SDK do Adaflow fica em infrastructure/." };
const APPLICATION = {
  group: ["**/application/**", "../application/*"],
  message: "O domínio não conhece os casos de uso.",
};

const HANDMADE_CONTROL = {
  selector: "JSXOpeningElement[name.name=/^(button|select|textarea|input)$/]",
  message: "Use o componente de @/components/ui. Se faltar um, crie lá e reaproveite nas outras telas.",
};

const restrict = (...patterns) => ({ "@typescript-eslint/no-restricted-imports": ["error", { patterns }] });

export default tseslint.config(
  { ignores: [".next/**", "coverage/**", "src/generated/**", "next-env.d.ts"] },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  ...next,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      complexity: ["error", 14],
      "max-depth": ["error", 4],
      "max-lines-per-function": ["error", { max: 100, skipBlankLines: true, skipComments: true }],
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-ignore": true, "ts-expect-error": "allow-with-description" },
      ],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "as", objectLiteralTypeAssertions: "never" },
      ],
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      ...restrict(ASTRYX, GENERATED),
    },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: ["src/components/ui/**", "src/**/*.test.tsx"],
    rules: { "no-restricted-syntax": ["error", HANDMADE_CONTROL] },
  },
  { files: ["src/components/ui/**"], rules: restrict(GENERATED) },
  { files: ["src/kernel/**"], rules: restrict(ASTRYX) },
  { files: ["src/modules/**"], rules: restrict(ASTRYX, GENERATED, OTHER_MODULE) },
  {
    files: ["src/modules/*/application/**"],
    rules: {
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
      ...restrict(ASTRYX, GENERATED, OTHER_MODULE, IO, KERNEL_IO, SDK),
    },
  },
  {
    files: ["src/modules/*/domain/**"],
    rules: {
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
      ...restrict(ASTRYX, GENERATED, OTHER_MODULE, IO, KERNEL_IO, SDK, APPLICATION),
    },
  },
  {
    files: ["**/*.test.{ts,tsx}", "tests/**"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
      "max-lines-per-function": "off",
      // Teste usa os dublês de tests/support e, na integração, o client sem withTenant para provar a RLS.
      ...restrict(ASTRYX),
    },
  },
);
