import { defineConfig } from 'vite'

export default defineConfig({
  // Portal hosts are dynamic. Dev also serves evals/runs/*/compare.html for the "Eval reports" portal.
  server: { host: '0.0.0.0', allowedHosts: true, watch: { ignored: ['**/.cache/**', '**/evals/runs/**', '**/evals/baseline/**'] } },
  preview: { host: '0.0.0.0', allowedHosts: true },
  build: { target: 'es2022' }
})
