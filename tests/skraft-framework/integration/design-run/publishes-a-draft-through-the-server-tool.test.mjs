// skraft_draft on the `skraft` server, as `skraft draft` on the command line: any host is offered
// it, since it conducts no run. The server runs in this process on the real adapters; git pushes
// to a bare repository on disk, gh is the fake of the design forge.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designRepository } from '../support/design-repository.mjs'
import { mcpHost } from '../mcp-server/mcp-host.mjs'
import { EPIC, SLUG, waitingDesign } from './waiting-design.mjs'

test('skraft_draft opens the draft pull request of a design that waits on a person, on a host that conducts the loop and on one that does not', async (t) => {
  for (const client of ['Visual Studio Code', 'claude-code']) {
    const forge = await waitingDesign(t)
    const host = mcpHost({ roots: [forge.cwd], client })
    await host.initialize()

    const drafted = await host.call('skraft_draft', {})

    assert.deepEqual([drafted.isError, drafted.content.length, JSON.parse(drafted.content[0].text)], [false, 1, {
      ok: true, slug: SLUG, code: null, reason: 'pull request #7 opened as a draft: https://github.example.com/acme/payment/pull/7',
    }], client)
    assert.deepEqual(forge.pulls().map(({ head, draft }) => [head, draft]), [[`design/${SLUG}`, true]])
    await host.close()
  }
})

test('skraft_draft answers a draft it does not publish with its code and reason, as a result the host reads, and takes no argument of its own', async (t) => {
  const forge = designRepository(t, { slug: SLUG, issues: EPIC })
  const host = mcpHost({ roots: [forge.cwd] })
  await host.initialize()
  await host.call('skraft_design', { epic: 7 })

  const refused = await host.call('skraft_draft', {})
  const unknown = await host.call('skraft_draft', { pr: 3 })

  assert.deepEqual([refused.isError, JSON.parse(refused.content[0].text).code, forge.pulls()], [false, 'draft-not-allowed', []])
  assert.deepEqual(unknown, { content: [{ type: 'text', text: 'skraft_draft takes only these arguments: workspace' }], isError: true })
  await host.close()
})
