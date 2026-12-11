import { fileURLToPath } from 'node:url';
import { defineProject } from 'vitest/config';

export default defineProject({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    name: 'playground-web:journeys',
    include: ['journeys/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
