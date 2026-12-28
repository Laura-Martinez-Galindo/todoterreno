import tseslint from 'typescript-eslint';

const forbid = (...group) => ['error', { patterns: [{ group, message: 'Rompe los límites de arquitectura.' }] }];

export default tseslint.config(
  { ignores: ['node_modules', '.factory', 'evals', 'eslint.config.js'] },
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      complexity: ['error', 8],
      'max-lines': ['error', 220],
      'max-lines-per-function': ['error', 60],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  // El núcleo decide: no toca disco, procesos ni red.
  { files: ['src/core/**'], rules: { 'no-restricted-imports': forbid('node:*', '../adapters/*', '../workflow/*', '../cli.ts') } },
  // El flujo coordina: solo conoce el núcleo y los puertos.
  { files: ['src/workflow/**'], rules: { 'no-restricted-imports': forbid('node:*', '../adapters/*', '../cli.ts') } },
  { files: ['src/adapters/**'], rules: { 'no-restricted-imports': forbid('../cli.ts') } },
  {
    files: ['tests/**'],
    rules: { '@typescript-eslint/no-floating-promises': 'off', 'max-lines-per-function': 'off' },
  },
);
