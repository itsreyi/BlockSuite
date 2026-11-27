import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Two projects so each test runs in the environment it actually needs:
// main/preload code is plain Node (sockets, node:http, no DOM), while the
// renderer needs jsdom plus the testing-library matchers. Running the main
// tests under jsdom worked, but it paid a jsdom setup on every file and left
// the assumption undocumented.
export default defineConfig({
  test: {
    globals: true,
    projects: [
      {
        test: {
          name: 'main',
          globals: true,
          // Vitest's default is 5s, which nobody here ever chose. Tests that
          // build a control plane spin up a fresh in-process Postgres and run
          // its migrations per test: about 1.1s locally and 3.2s on a CI
          // runner, and whichever test runs first in a file also carries the
          // one-time WASM and module initialisation. That put the first test
          // at roughly 4.4s against a 5s ceiling, and it duly timed out in CI
          // on a pull request that touched none of this code.
          //
          // 30s is a chosen budget, near ten times the observed cost, so the
          // margin is no longer a coin flip on a loaded runner. It is still a
          // ceiling: a genuine hang fails, just 30s later rather than 5s.
          testTimeout: 30_000,
          // A spy left in place outsurvives the test that installed it and
          // silently changes the ones that follow in the same file (a stubbed
          // console.error in tunnel-client.test.ts was the case that prompted
          // this). Restoring after every test makes that impossible.
          restoreMocks: true,
          environment: 'node',
          include: ['tests/main/**/*.test.ts', 'tests/preload/**/*.test.ts']
        }
      },
      {
        plugins: [react()],
        test: {
          name: 'renderer',
          globals: true,
          testTimeout: 30_000,
          restoreMocks: true,
          environment: 'jsdom',
          setupFiles: ['./tests/setup.ts'],
          include: ['tests/renderer/**/*.test.{ts,tsx}', 'tests/boot/**/*.test.{ts,tsx}']
        }
      }
    ]
  }
})
