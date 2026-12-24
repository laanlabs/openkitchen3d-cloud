// Runs generate.test.ts inside an OpenPlan3D checkout, with its real importer and exporter.
// Usage: scripts/openplan-reexport/run.sh
import { fileURLToPath } from 'node:url';

const openplan = process.env.OPENPLAN3D_DIR;
const { catalogAssets } = await import(`${openplan}/tooling/catalog-assets.mjs`);

export default {
  root: openplan,
  plugins: [catalogAssets()],
  resolve: {
    alias: {
      '$lib': `${openplan}/src/lib`,
      '$app/paths': `${openplan}/tests/fixtures/app-paths.ts`,
    },
  },
  test: {
    environment: 'node',
    setupFiles: [`${openplan}/tests/fixtures/indexeddb.ts`],
    globals: true,
    include: [fileURLToPath(new URL('./generate.test.ts', import.meta.url))],
  },
};
