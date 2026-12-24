// D118: the hand-test server serves only the built app's folder, only to this
// laptop. Uses a made-up project with a made-up private/ folder beside it.

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAppServer, start, stop } from './offline-hand-test.mjs'

let project: string
let server: Server
let port: number

beforeAll(async () => {
  project = mkdtempSync(join(tmpdir(), 'hand-test-server-'))
  mkdirSync(join(project, 'dist/assets'), { recursive: true })
  mkdirSync(join(project, 'dist-other'))
  mkdirSync(join(project, 'private'))
  writeFileSync(join(project, 'dist/index.html'), 'the page')
  writeFileSync(join(project, 'dist/assets/app.js'), 'the code')
  writeFileSync(join(project, 'dist-other/secret.txt'), 'SECRET')
  writeFileSync(join(project, 'private/secret.txt'), 'SECRET')
  writeFileSync(join(project, 'package.json'), 'SECRET')
  symlinkSync(join(project, 'private/secret.txt'), join(project, 'dist/link.txt'))
  symlinkSync(join(project, 'private'), join(project, 'dist/linked'))
  server = createAppServer(() => join(project, 'dist'))
  port = ((await start(server, 0)) as AddressInfo).port
})
afterAll(async () => {
  await stop(server)
  rmSync(project, { recursive: true, force: true })
})

// Sends the address exactly as written: ".." is not tidied away first.
const get = (path: string, method = 'GET', host = '127.0.0.1') =>
  new Promise<{ status?: number; body: string }>((resolve, reject) => {
    const sent = request({ host, port, path, method, timeout: 2000 }, (response) => {
      let body = ''
      response.on('data', (part) => (body += part))
      response.on('end', () => resolve({ status: response.statusCode, body }))
    })
    sent.on('error', reject)
    sent.on('timeout', () => sent.destroy(new Error('timeout')))
    sent.end()
  })

describe('the hand-test server', () => {
  it('serves the built app', async () => {
    expect(await get('/daily-record/')).toEqual({ status: 200, body: 'the page' })
    expect(await get('/daily-record/index.html?x')).toEqual({ status: 200, body: 'the page' })
    expect(await get('/daily-record/assets/app.js')).toEqual({ status: 200, body: 'the code' })
  })

  it.each([
    '/daily-record/../private/secret.txt',
    '/daily-record/../../private/secret.txt',
    '/daily-record/%2e%2e/private/secret.txt',
    '/daily-record/..%2fprivate%2fsecret.txt',
    '/daily-record/%252e%252e/private/secret.txt',
    '/daily-record/assets/../../private/secret.txt',
    '/daily-record/..\\private\\secret.txt',
    '/daily-record/../dist-other/secret.txt',
    '/daily-record/../package.json',
    '/daily-record/link.txt',
    '/daily-record/linked/secret.txt',
    '/daily-record/%00',
    '/daily-record/%',
    '/daily-record/assets',
    '/private/secret.txt',
    '/package.json',
    '/../private/secret.txt',
    '/',
  ])('refuses %s', async (path) => {
    const { status, body } = await get(path)
    expect(status).toBe(404)
    expect(body).not.toContain('SECRET')
  })

  it('only answers GET and HEAD', async () => {
    expect((await get('/daily-record/', 'POST')).status).toBe(404)
  })

  it('listens on this laptop only (127.0.0.1)', async () => {
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1')
    // The laptop's address on the Wi-Fi, if it has one, gets no answer.
    const others = Object.values(networkInterfaces()).flat().filter((one) => one && !one.internal && one.family === 'IPv4')
    for (const other of others) await expect(get('/daily-record/', 'GET', other!.address)).rejects.toThrow()
  })
})
