import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests : le domaine depuis ses sources (pas besoin de le construire avant).
// En exécution (`node src/server.ts`), l'API charge son `dist` : les scripts `dev*` le construisent.
export default defineConfig({
  // PGlite à froid (WebAssembly + migrations) peut dépasser 5 s sur la CI.
  test: { testTimeout: 20_000 },
  resolve: {
    alias: {
      '@nessapp/domain': fileURLToPath(new URL('../../packages/domain/src/index.ts', import.meta.url)),
    },
  },
});
