// The contract-testing skill's examples, imported as written into a real Microcks.
// Needs Docker: skipped where no Linux container can run, except on a Linux CI, which must run it.
import { test, describe, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const IMAGE = process.env.MICROCKS_IMAGE ?? 'docker.io/microcks/microcks-uber:1.14.0-native'
const EXAMPLES = new URL('../../../plugins/skraft-framework/skills/contract-testing/examples/', import.meta.url)

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()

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
  let container
  let url

  // One Microcks per page: 01 and 02 both write eligibility-check-api.yaml.
  beforeEach(async () => {
    container = docker('run', '-d', '--rm', '-p', '127.0.0.1::8080', IMAGE)
    url = `http://${docker('port', container, '8080/tcp').split('\n')[0]}`
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await fetch(`${url}/api/services`).then((r) => r.ok, () => false)) return
      await sleep(500)
    }
    throw new Error(`Microcks did not start:\n${docker('logs', container)}`)
  }, { timeout: 300_000 })

  afterEach(() => container && docker('rm', '-f', container))

  async function importPage(page) {
    for (const { name, content, main } of artifactsOf(page)) {
      const form = new FormData()
      form.append('file', new Blob([content]), name)
      const response = await fetch(`${url}/api/artifact/upload?mainArtifact=${main}`, { method: 'POST', body: form })
      assert.equal(response.status, 201, `${name} is imported: ${await response.text()}`)
    }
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

  test('04 gives Microcks one event message per example', async () => {
    await importPage('04-asyncapi-kafka.md')

    assert.deepEqual(await exampleNames('MonAssurance Events API', 'SUBSCRIBE eligibility.checked'), [
      'Eligible driver event', 'Underage driver event', 'Young driver event with surcharge',
    ])
  })
})
