import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'playground-mobile',
    include: ['src/**/*.test.ts'],
  },
});
