import js from '@eslint/js'
import hooks from 'eslint-plugin-react-hooks'
import ts from 'typescript-eslint'

export default ts.config(
  js.configs.recommended,
  ts.configs.recommended,
  { files: ['src/client/**'], extends: [hooks.configs.flat.recommended] },
  { rules: { '@typescript-eslint/no-non-null-assertion': 'off' } },
)
