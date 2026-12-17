// security-base の共通設定（configs/eslint.config.base.mjs）に、このリポジトリの実行環境を足したもの。
import securityBase from './configs/eslint.config.base.mjs';
import globals from 'globals';

export default [
  ...securityBase,
  {
    ignores: ['test-results/', 'playwright-report/', '.serena/'],
  },
  {
    // index.html から <script> で読み込む素の JS（ビルドなし）。Node 側のテストからも require される。
    files: ['lunchSpots.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, module: 'readonly' },
    },
  },
  {
    files: ['**/*.test.js', 'tests/**/*.js', 'playwright.config.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
  },
];
