import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [preact()],
  // Relative paths, so the built app works from any sub-folder, such as
  // https://<username>.github.io/<repo>/, whatever the names turn out to be.
  base: './',
  build: {
    // D44: Vite's module-preload helper uses fetch(), which the network
    // scan of the built app refuses, so it is turned off. Preloading is only
    // a speed-up hint: without the helper, every browser still loads the app
    // normally. (Today the app is a single file, so there is nothing to preload.)
    modulePreload: { polyfill: false },
  },
})
