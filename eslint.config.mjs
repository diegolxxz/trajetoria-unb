import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'node_modules/**', '.venv/**', '.playwright-mcp/**'] },
  js.configs.recommended,
  {
    files: ['public/js/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, AppUnB: 'readonly', CalculosUnB: 'readonly' },
    },
  },
  {
    files: ['public/js/functionality.js'],
    rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^(adicionarDisciplina|removerDisciplina)$' }] },
  },
  {
    files: ['public/js/explorador-dados.js'],
    languageOptions: { globals: { module: 'readonly', ExploradorDados: 'off' } },
  },
  { files: ['public/js/globo.js'], rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^Globo$' }] } },
  {
    files: ['public/js/som.js'],
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^SomExplorador$' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['public/js/explorador.js', 'public/js/intercambio-globo.js'],
    languageOptions: { globals: { ExploradorDados: 'readonly', Globo: 'readonly', SomExplorador: 'readonly' } },
  },
  { files: ['public/js/calculos.js'], languageOptions: { globals: { module: 'readonly', CalculosUnB: 'off' } } },
  {
    files: ['public/js/glossario-busca.js'],
    languageOptions: { globals: { module: 'readonly', GlossarioUnB: 'off' } },
  },
  { files: ['public/js/glossario.js'], languageOptions: { globals: { GlossarioUnB: 'readonly' } } },
  { files: ['public/js/grade-horarios.js'], languageOptions: { globals: { module: 'readonly' } } },
  { files: ['public/js/grade-classificacao.js'], languageOptions: { globals: { module: 'readonly' } } },
  {
    files: ['public/js/grade-calculos.js'],
    languageOptions: {
      globals: { module: 'readonly', require: 'readonly', GradeHorarios: 'readonly', GradeClassificacao: 'readonly' },
    },
  },
  {
    files: ['public/js/common.js'],
    languageOptions: { globals: { AppUnB: 'off' } },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^AppUnB$' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  { files: ['public/js/cursos.js'], rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^CURSOS$' }] } },
  {
    files: ['public/sw.js'],
    languageOptions: { sourceType: 'script', globals: globals.serviceworker },
  },
  { files: ['**/*.mjs', 'tests/**/*.cjs'], languageOptions: { globals: globals.node } },
];
