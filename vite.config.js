import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  // IMPORTANT: Replace <YOUR_REPO_NAME> with your GitHub repository name
  base: '/<YOUR_REPO_NAME>/',

  build: {
    outDir: 'dist',
  },
  server: {
    port: 5173,
    strictPort: false, // auto switch to next port if 5173 is in use
    open: true, // cleanly open browser when server is fully ready
  }
});
