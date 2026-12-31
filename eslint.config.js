import vue from 'eslint-plugin-vue'
import ts from 'typescript-eslint'

const PACKAGES = { vue: { group: ['vue', 'vue-router', '@vue/*'], message: 'Only src/ui uses Vue.' }, dexie: { group: ['dexie'], message: 'Only src/data uses Dexie.' } }
const folder = (name, message) => ({ group: [`**/${name}/**`], message })
/** Which folders may not use what. Every folder may use src/domain. */
const layer = (files, patterns, ignores = []) => ({ files, ignores, rules: { 'no-restricted-imports': ['error', { patterns }] } })

export default ts.config(
  // page/ is on hold: it was made for an older layout of the data.
  { ignores: ['dist/**', 'dist-page/**', 'data/**', 'page/**'] },
  ts.configs.recommended,
  vue.configs['flat/recommended'],
  { files: ['**/*.vue'], languageOptions: { parserOptions: { parser: ts.parser } } },
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      // A name with _ in front leaves a field out of a copy.
      '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      // How templates are laid out is up to whoever writes them.
      'vue/max-attributes-per-line': 'off',
      'vue/first-attribute-linebreak': 'off',
      'vue/html-closing-bracket-newline': 'off',
      'vue/html-indent': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/multiline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/attributes-order': 'off',
      // TypeScript says it with a question mark.
      'vue/require-default-prop': 'off',
    },
  },
  layer(['src/domain/**'], [PACKAGES.vue, PACKAGES.dexie, folder('data', 'src/domain knows no database.'), folder('drive', 'src/domain knows no Drive.'), folder('ui', 'src/domain knows no pages.')], ['src/domain/**/*.test.ts']),
  layer(['src/data/**'], [PACKAGES.vue, folder('drive', 'src/data knows no Drive.'), folder('ui', 'src/data knows no pages.')], ['src/data/**/*.test.ts']),
  layer(['src/drive/**'], [PACKAGES.vue, PACKAGES.dexie, folder('ui', 'src/drive knows no pages.')], ['src/drive/**/*.test.ts']),
  layer(['src/ui/**'], [PACKAGES.dexie, { group: ['**/data/db'], message: 'Pages use the functions in src/data, not its tables.' }], ['src/ui/**/*.test.ts', 'src/ui/useLiveQuery.ts']),
)
