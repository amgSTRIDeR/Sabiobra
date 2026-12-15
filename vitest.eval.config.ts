import { defineConfig } from 'vitest/config';

// LLM evals against a real model provider; kept out of `pnpm test`, which never calls a model.
export default defineConfig({
  test: {
    include: ['apps/extension/evals/**/*.eval.ts'],
    // One generation at a time, each up to the provider's 300 s timeout.
    fileParallelism: false,
    testTimeout: 600_000,
    hookTimeout: 30_000,
  },
});
