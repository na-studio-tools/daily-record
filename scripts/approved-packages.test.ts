// Gap 5 (CLAUDE.md, Privacy rules D33): every npm package must be approved.
//
// This test fails if package.json lists any package that is not below, or if
// a package below has been removed. To add a package: first ask, explain what
// it does and confirm it makes no network calls. Only after approval, add it
// here in the same change that installs it.
//
// This only checks names. It cannot tell what a package does; that check is
// done by a person before approval.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Shipped to the phone as part of the app.
const APPROVED_DEPENDENCIES = [
  'preact', // draws the screens; no network calls
  'idb', // easier use of the browser's own database (IndexedDB); approved D35, scan 0
]

// Used only on the developer's computer; not shipped in the app.
const APPROVED_DEV_DEPENDENCIES = [
  '@preact/preset-vite', // lets Vite build Preact code
  '@types/node', // type information for the scripts/ files
  'fake-indexeddb', // stand-in database in memory, for tests only; approved D35, scan 0
  'typescript', // checks types
  'vite', // builds the app and runs the local preview
  'vitest', // runs the tests
]

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
)

describe('approved packages', () => {
  it('package.json dependencies are exactly the approved list', () => {
    expect(Object.keys(packageJson.dependencies ?? {}).sort()).toEqual(
      [...APPROVED_DEPENDENCIES].sort(),
    )
  })

  it('package.json devDependencies are exactly the approved list', () => {
    expect(Object.keys(packageJson.devDependencies ?? {}).sort()).toEqual(
      [...APPROVED_DEV_DEPENDENCIES].sort(),
    )
  })

  it('has no other kinds of dependency', () => {
    expect(packageJson.optionalDependencies).toBeUndefined()
    expect(packageJson.peerDependencies).toBeUndefined()
    expect(packageJson.bundleDependencies).toBeUndefined()
    expect(packageJson.bundledDependencies).toBeUndefined()
  })
})
