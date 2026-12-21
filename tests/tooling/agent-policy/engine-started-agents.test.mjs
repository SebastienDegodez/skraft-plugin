import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

import { findShippedWorkflows } from '../../../eng/lib/shipped-workflows.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))

test('the agent the engine starts to read a reply to the architect\'s open questions is one the design workflow names, and no other workflow', () => {
  const naming = findShippedWorkflows(root).filter(({ agents }) => agents.includes('reply-interpreter')).map(({ path }) => path)
  assert.deepEqual(naming, ['plugins/skraft-framework/workflows/design.skraft.dot'])
})
