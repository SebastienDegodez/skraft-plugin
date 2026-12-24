// The contract-testing skill's examples, imported as written into a real Microcks.
// Needs Docker: skipped where no Linux container can run, except on a Linux CI, which must run it.
import { test, describe, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'

const EXAMPLES = new URL('../../../plugins/skraft-framework/skills/contract-testing/examples/', import.meta.url)
const DISPATCHERS = new URL('../references/dispatchers.md', EXAMPLES)
const BACKEND = 'https://backend.example/api'

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()

/** The image the skills ask for: the latest stable release, native. */
function latestNativeImage() {
  const tags = execFileSync('git', ['ls-remote', '--tags', '--sort=-v:refname', 'https://github.com/microcks/microcks'], { encoding: 'utf8' })
  const [, version] = tags.match(/refs\/tags\/(\d+\.\d+\.\d+)$/m) ?? assert.fail('Microcks has a stable release tag')
  return `docker.io/microcks/microcks-uber:${version}-native`
}

function noLinuxDocker() {
  if (process.env.CI && process.platform === 'linux') return false
  const info = spawnSync('docker', ['info', '--format', '{{.OSType}}'], { encoding: 'utf8' })
  return info.status === 0 && info.stdout.trim() === 'linux' ? false : 'no Docker able to run a Linux container'
}

/** The YAML files an example page tells the reader to write: each block opens with its path in a comment. */
function artifactsOf(page) {
  const markdown = readFileSync(new URL(page, EXAMPLES), 'utf8').replaceAll('\r\n', '\n')
  return [...markdown.matchAll(/```yaml\n(# \S*\/([\w.-]+\.yaml)\n[\s\S]*?)```/g)]
    .map(([, content, name]) => ({ name, content, main: !/\.api(examples|metadata)\.yaml$/.test(name) }))
    .sort((a, b) => Number(b.main) - Number(a.main))
}

describe('contract-testing examples in a real Microcks', { skip: noLinuxDocker() }, () => {
  const image = process.env.MICROCKS_IMAGE ?? latestNativeImage()
  let container
  let url

  // One Microcks per page: 01 and 02 both write eligibility-check-api.yaml.
  beforeEach(async () => {
    container = docker('run', '-d', '--rm', '--add-host', 'host.docker.internal:host-gateway', '-p', '127.0.0.1::8080', image)
    url = `http://${docker('port', container, '8080/tcp').split('\n')[0]}`
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await fetch(`${url}/api/services`).then((r) => r.ok, () => false)) return
      await sleep(500)
    }
    throw new Error(`Microcks did not start:\n${docker('logs', container)}`)
  }, { timeout: 300_000 })

  afterEach(() => container && docker('rm', '-f', container))

  async function importArtifact({ name, content, main }) {
    const form = new FormData()
    form.append('file', new Blob([content]), name)
    const response = await fetch(`${url}/api/artifact/upload?mainArtifact=${main}`, { method: 'POST', body: form })
    assert.equal(response.status, 201, `${name} is imported: ${await response.text()}`)
  }

  async function importPage(page) {
    for (const artifact of artifactsOf(page)) await importArtifact(artifact)
  }

  /** Puts a dispatcher of dispatchers.md on the POST of page 02, its backend URL replaced by a local one. */
  async function importDispatcher(dispatcher, backendUrl) {
    const reference = readFileSync(DISPATCHERS, 'utf8').replaceAll('\r\n', '\n')
    const [, snippet] = reference.match(new RegExp(`\`\`\`yaml\\n(dispatcher: ${dispatcher}\\n[\\s\\S]*?)\`\`\``)) ?? assert.fail(`dispatchers.md shows ${dispatcher}`)
    const metadata = artifactsOf('02-openapi-js-dispatcher.md').find(({ name }) => name.endsWith('.apimetadata.yaml'))
    const operation = snippet.replace(BACKEND, backendUrl).replace(/^(?=.)/gm, '    ')
    await importArtifact({ ...metadata, content: metadata.content.replace(/ {4}dispatcher: [\s\S]*/, operation) })
  }

  async function exampleNames(service, operation) {
    const services = await (await fetch(`${url}/api/services`)).json()
    const { id } = services.find(({ name }) => name === service) ?? assert.fail(`${service} is imported`)
    const { messagesMap } = await (await fetch(`${url}/api/services/${id}?messages=true`)).json()
    return (messagesMap[operation] ?? []).map((e) => (e.eventMessage ?? e.response).name).sort()
  }

  test('01 routes a GET on its path parameter', async () => {
    await importPage('01-openapi-path-parameter.md')

    const ask = async (driverId) => {
      const response = await fetch(`${url}/rest/Eligibility+Check+API/1.0.0/eligibilities/${driverId}`)
      const { eligible, reason, code } = await response.json()
      return { status: response.status, eligible, reason, code }
    }
    assert.deepEqual(await ask('DRV-001'), { status: 200, eligible: true, reason: null, code: undefined })
    assert.deepEqual(await ask('DRV-SUSPENDED'), { status: 200, eligible: false, reason: 'SUSPENDED_LICENSE', code: undefined })
    assert.deepEqual(await ask('DRV-NEVER-SEEN'), { status: 404, eligible: undefined, reason: undefined, code: 'DRIVER_NOT_FOUND' })
  })

  test('02 routes a POST on its body with a JS dispatcher', async () => {
    await importPage('02-openapi-js-dispatcher.md')

    const ask = async (body) => {
      const response = await fetch(`${url}/rest/Eligibility+Check+API/1.0.0/eligibilities`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const { eligible, surcharge, code } = await response.json()
      return { status: response.status, eligible, surcharge, code }
    }
    assert.deepEqual(await ask({ driverAge: 17, vehicleType: 'CAR' }), { status: 200, eligible: false, surcharge: null, code: undefined })
    assert.deepEqual(await ask({ driverAge: 25, vehicleType: 'CAR' }), { status: 200, eligible: true, surcharge: 0.25, code: undefined })
    assert.deepEqual(await ask({ driverAge: 26, vehicleType: 'CAR' }), { status: 200, eligible: true, surcharge: 0, code: undefined })
    assert.deepEqual(await ask({ driverAge: 35 }), { status: 422, eligible: undefined, surcharge: undefined, code: 'VALIDATION_ERROR' })
  })

  test('03 gives Microcks one event message per example', async () => {
    await importPage('03-asyncapi-events.md')

    assert.deepEqual(await exampleNames('Eligibility Events', 'SUBSCRIBE eligibility.checked'), [
      'Eligible driver', 'Underage driver',
    ])
  })

  describe('with a real API behind the mock', () => {
    let realApi

    beforeEach(async () => {
      realApi = createServer((request, response) => {
        response.writeHead(203, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ calledPath: request.url }))
      })
      await new Promise((listening) => realApi.listen(0, '0.0.0.0', listening))
    })

    afterEach(() => new Promise((closed) => realApi.close(closed)))

    const backendUrl = () => `http://host.docker.internal:${realApi.address().port}/api`

    const ask = async (driverAge) => {
      const response = await fetch(`${url}/rest/Eligibility+Check+API/1.0.0/eligibilities`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ driverAge, vehicleType: 'CAR' }),
      })
      return { status: response.status, body: await response.json() }
    }
    const fromRealApi = { status: 203, body: { calledPath: '/api/eligibilities' } }

    test('PROXY sends every call to the real API', async () => {
      await importPage('02-openapi-js-dispatcher.md')
      await importDispatcher('PROXY', backendUrl())

      assert.deepEqual(await ask(16), fromRealApi)
    })

    test('PROXY_FALLBACK answers the known case, the real API the rest', async () => {
      await importPage('02-openapi-js-dispatcher.md')
      await importDispatcher('PROXY_FALLBACK', backendUrl())

      assert.deepEqual(await ask(16), { status: 200, body: { eligible: false, surcharge: null } })
      assert.deepEqual(await ask(70), fromRealApi)
    })
  })
})
