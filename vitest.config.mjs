import { defineConfig } from 'vitest/config'

export default defineConfig({ test: { globalSetup: './scripts/temp-root.mjs' } })
