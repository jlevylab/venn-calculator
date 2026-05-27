import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { anthropicProxyPlugin } from './server/anthropic-proxy';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiKey = env.ANTHROPIC_API_KEY;

  return {
    plugins: [react(), anthropicProxyPlugin({ apiKey })],
    server: {
      port: 5173,
      fs: {
        // Project lives in Dropbox; the user accesses it via a junction
        // (C:\ClaudeWS\...), so Vite's project-root canonicalization picks a
        // different absolute path than file resolution does. Relaxing strict
        // mode avoids the resulting "file not found" on otherwise-existing
        // sources. Fine for local-only dev.
        strict: false,
      },
    },
  };
});
