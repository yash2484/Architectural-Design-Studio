import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      input: ['index.html', 'editor.html', 'workspace.html'].map(file => resolve(import.meta.dirname, file)),
    },
  },
});
