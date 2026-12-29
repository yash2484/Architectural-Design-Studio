import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      input: ['index.html', 'workspace.html', 'study.html', 'editor.html'].map(file => resolve(import.meta.dirname, file)),
    },
  },
});
