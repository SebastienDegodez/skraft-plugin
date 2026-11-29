// skraft-prd-slicer: the GitHub Agentic Workflow that slices the PRD of an issue. Its script
// decides what an event asks, finds the PRD, reads the product owner's answers and renders the
// comments; the dynamic workflow does the slicing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { LABEL, MAX_STORIES, commandOf, epicOf, findPrd, forgeEnv, gate, markerOf, nextEpic, parseAnswers, renderEpics, renderProposal,
  renderPublished, renderQuestions, slugOf, stepOf, tooBig }
  from '../../../plugins/skraft-backlog/workflows/shared/skraft-prd-slicer.mjs'

const root = fileURLToPath(new URL('../../../plugins/skraft-backlog/', import.meta.url))
const read = (path) => readFileSync(join(root, path), 'utf8')
const version = JSON.parse(read('plugin.json')).version
const frontmatterOf = (path) => read(path).split('---\n')[1]
const frontmatter = frontmatterOf('workflows/skraft-prd-slicer.md')
const core = frontmatterOf('workflows/shared/skraft-prd-slicer-core.md')
const labelled = { number: 7, state: 'open', labels: [{ name: LABEL }] }
const member = { author_association: 'MEMBER', user: { type: 'User' } }

test('the label starts the slicing; a team comment answers, `/skraft accept` accepts, `/skraft next` cuts the next epic', () => {
  assert.deepEqual(gate({ eventName: 'issues', payload: { action: 'labeled', label: { name: LABEL }, issue: labelled } }), { run: true, issue: '7', action: 'start', epic: '' })
  assert.deepEqual(gate({ eventName: 'issue_comment', payload: { issue: labelled, comment: { ...member, body: '1B 2A' } } }), { run: true, issue: '7', action: 'answer', epic: '' })
  assert.deepEqual(gate({ eventName: 'issue_comment', payload: { issue: labelled, comment: { ...member, body: '/skraft accept' } } }), { run: true, issue: '7', action: 'accept', epic: '' })
  assert.deepEqual(gate({ eventName: 'issue_comment', payload: { issue: labelled, comment: { ...member, body: '/skraft next ep-003' } } }), { run: true, issue: '7', action: 'next', epic: 'EP-003' })
  assert.deepEqual(gate({ eventName: 'workflow_dispatch', issue: '9', action: 'next', epic: 'EP-002' }), { run: true, issue: '9', action: 'next', epic: 'EP-002' })
  assert.deepEqual(gate({ eventName: 'workflow_dispatch', issue: '9', action: '' }), { run: true, issue: '9', action: 'start', epic: '' })
  assert.deepEqual(commandOf('Voir aussi /skraft next'), { action: 'answer', epic: '' }, 'a command counts only at the start of the comment')
})

test('another label, an outsider, a bot, a closed or unlabelled issue, a pull request: nothing runs', () => {
  const refused = [
    gate({ eventName: 'issues', payload: { action: 'labeled', label: { name: 'bug' }, issue: labelled } }),
    gate({ eventName: 'issue_comment', payload: { issue: labelled, comment: { author_association: 'NONE', user: { type: 'User' }, body: '/skraft accept' } } }),
    gate({ eventName: 'issue_comment', payload: { issue: labelled, comment: { author_association: 'MEMBER', user: { type: 'Bot' }, body: 'x' } } }),
    gate({ eventName: 'issue_comment', payload: { issue: { ...labelled, state: 'closed' }, comment: { ...member, body: 'x' } } }),
    gate({ eventName: 'issue_comment', payload: { issue: { ...labelled, labels: [] }, comment: { ...member, body: 'x' } } }),
    gate({ eventName: 'issue_comment', payload: { issue: { ...labelled, pull_request: {} }, comment: { ...member, body: 'x' } } }),
  ]
  assert.ok(refused.every((r) => r.run === false))
})

test('answers in the short form, mixed with prose: each letter picks its option, the prose stays as context', () => {
  const questions = [
    { id: 'epics', options: ['Une seule', 'Par capacité'] },
    { id: 'milestones', options: ['MVP', 'Un seul', 'Par parcours'] },
  ]
  const { answers, prose } = parseAnswers('1B, Q2: c\nLe service documents doit rester à part.', questions)
  assert.deepEqual(answers, { epics: 'Par capacité', milestones: 'Par parcours' })
  assert.equal(prose, 'Le service documents doit rester à part.')
  assert.deepEqual(parseAnswers('3A et 1Z', questions).answers, {}, 'a question or an option that does not exist answers nothing')
})

test('the PRD: a file the issue names, else the only PRD, else the closest to confirm, else the issue body', () => {
  const files = [
    { path: 'docs/prd/eligibilite.md', text: '# Éligibilité au permis\n' },
    { path: 'docs/prd/justificatifs-prd.md', text: '---\nprd_id: "PRD-JUST"\n---\n# Justificatifs\n' },
    { path: 'README.md', text: '# Demo' },
  ]
  assert.deepEqual(findPrd({ title: 'x', body: 'Voir eligibilite.md', comments: [], files }), { path: 'docs/prd/eligibilite.md', confirm: [] })
  assert.deepEqual(findPrd({ title: 'x', body: 'PRD-JUST à découper', comments: [], files }), { path: 'docs/prd/justificatifs-prd.md', confirm: [] })
  assert.deepEqual(findPrd({ title: 'x', body: '', comments: [], files: files.slice(1) }), { path: 'docs/prd/justificatifs-prd.md', confirm: [] })
  const twoPrds = [{ path: 'docs/a-prd.md', text: '# Paiement en ligne' }, { path: 'docs/b-prd.md', text: '# Justificatifs du permis' }]
  assert.deepEqual(findPrd({ title: 'Découper les justificatifs du permis', body: '', comments: [], files: twoPrds }),
    { path: 'docs/b-prd.md', confirm: ['docs/b-prd.md', 'docs/a-prd.md'] })
  assert.deepEqual(findPrd({ title: 'x', body: 'FR-001: Le client commande.', comments: [], files: [] }), { body: 'FR-001: Le client commande.' })
  assert.equal(findPrd({ title: 'x', body: 'Rien ici', comments: [], files: [] }), null)
})

test('every question in one comment, options lettered, the recommendation marked', () => {
  const comment = renderQuestions([{ id: 'epics', question: 'Comment découper ?', why: 'Pourquoi.', options: ['Une seule', 'Par capacité'], recommended: 1 }], { language: 'fr' })
  assert.match(comment, /^### Questions avant le découpage[\s\S]*\*\*1\. Comment découper \?\*\*\n> Pourquoi\.\n- A\) Une seule\n- B\) Par capacité ★/)
  assert.ok(comment.endsWith(markerOf('questions')))
  assert.equal(slugOf(7), 'prd-issue-7')
})

const story = (id, n) => ({ id: `${id}-S${String(n).padStart(2, '0')}`, title: `Story ${n}`, effort: 2, milestone: 'v0.1', after: [] })
const map = {
  epics: [
    { id: 'EP-001', title: 'Éligibilité', outcome: 'décider', covers: ['FR-001', 'FR-002'], stories: [story('EP-001', 1), { ...story('EP-001', 2), after: ['EP-001-S01'] }] },
    { id: 'EP-002', title: 'Justificatifs', outcome: 'déposer', covers: ['FR-003'], stories: [] },
  ],
  milestones: [{ title: 'v0.1' }], deferred: [{ id: 'FR-009', reason: 'plus tard' }], decisions: ['Une épic par capacité'],
}

test('the epics come first, without any story; their acceptance announces the cut one epic at a time', () => {
  const epics = renderEpics({ ...map, epics: map.epics.map((e) => ({ ...e, stories: [] })) }, { language: 'fr' })
  assert.match(epics, /^### Épics proposées\n\n- \*\*EP-001 — Éligibilité\*\* : décider \(FR-001, FR-002\)\n- \*\*EP-002 — Justificatifs\*\* : déposer \(FR-003\)/)
  assert.match(epics, /\*\*Décisions\*\*\n- Une épic par capacité/)
  assert.match(epics, /Commentez `\/skraft accept` pour valider ces épics : les stories sont ensuite découpées une épic à la fois/)
  assert.doesNotMatch(epics, /EP-001-S01/)
  assert.equal(stepOf([{ body: epics }, { body: 'merci' }]), 'epics')
})

test('the stories of one epic: only that epic, how to accept it, and the epic it is about in the marker', () => {
  const proposal = renderProposal(map, { language: 'fr', epic: 'EP-001' })
  assert.match(proposal, /^### Stories proposées pour EP-001\n\n\*\*EP-001 — Éligibilité\*\* : décider\n- EP-001-S01 Story 1 \(2\) · v0\.1\n- EP-001-S02 Story 2 \(2\) · v0\.1 · après EP-001-S01/)
  assert.doesNotMatch(proposal, /EP-002/)
  assert.match(proposal, /Commentez `\/skraft accept` pour créer les issues de EP-001/)
  assert.equal(stepOf([{ body: proposal }]), 'proposal')
  assert.equal(epicOf([{ body: proposal }, { body: 'ok' }]), 'EP-001')
})

test(`past ${MAX_STORIES} stories an epic cannot be accepted: the proposal asks to split it`, () => {
  const big = { ...map, epics: [{ ...map.epics[0], stories: Array.from({ length: MAX_STORIES + 1 }, (_, i) => story('EP-001', i + 1)) }] }
  const full = { ...map, epics: [{ ...map.epics[0], stories: Array.from({ length: MAX_STORIES }, (_, i) => story('EP-001', i + 1)) }] }
  assert.equal(MAX_STORIES, 25)
  assert.equal(tooBig(big, 'EP-001'), true)
  assert.equal(tooBig(full, 'EP-001'), false)
  const proposal = renderProposal(big, { language: 'en', epic: 'EP-001' })
  assert.match(proposal, /\*\*More than 25 stories: the epic must be split before anything is created\.\*\*/)
  assert.doesNotMatch(proposal, /`\/skraft accept`/)
  assert.equal(epicOf([{ body: proposal }]), 'EP-001')
})

test('the next epic: the one asked for, else the first one not published; none left once all are published', () => {
  assert.deepEqual(nextEpic(map, [], ''), { epic: 'EP-001' })
  assert.deepEqual(nextEpic(map, ['EP-001'], ''), { epic: 'EP-002' })
  assert.deepEqual(nextEpic(map, [], 'EP-002'), { epic: 'EP-002' })
  assert.match(nextEpic(map, ['EP-001'], 'EP-001').refused, /EP-001 is already published/)
  assert.match(nextEpic(map, [], 'EP-404').refused, /EP-404 is not an epic of the map: EP-001, EP-002/)
  assert.equal(nextEpic(map, ['EP-001', 'EP-002'], ''), null)
})

test('after a publication: what is left and how to go on; after the last epic, done', () => {
  const left = renderPublished({ created: 3, epic: 'EP-001', remaining: ['EP-002', 'EP-003'], language: 'fr' })
  assert.match(left, /^3 issues créées pour EP-001\. Épics restantes : EP-002, EP-003\.\n\nCommentez `\/skraft next` pour découper EP-002/)
  assert.equal(stepOf([{ body: left }]), 'published')
  const done = renderPublished({ created: 2, epic: 'EP-003', remaining: [], language: 'en' })
  assert.match(done, /Every epic is published: the PRD issue is closed\./)
  assert.equal(stepOf([{ body: done }]), 'done')
})

test('GitHub Enterprise Server: gh talks to the server the workflow runs on, with the enterprise token', () => {
  assert.deepEqual(forgeEnv({ GITHUB_SERVER_URL: 'https://github.com', GH_TOKEN: 't' }), {})
  assert.deepEqual(forgeEnv({ GITHUB_SERVER_URL: 'https://ghe.example.com', GH_TOKEN: 't' }), { GH_HOST: 'ghe.example.com', GH_ENTERPRISE_TOKEN: 't' })
  assert.deepEqual(forgeEnv({ GITHUB_SERVER_URL: 'https://ghe.example.com', GH_HOST: 'other' }), {}, 'a host already set is kept')
})

test('the workflow: label and comment triggers, reaction, read-only agent; its shared component holds the steps, the writes and the pins', () => {
  for (const pattern of [/issues:\n\s+types: \[labeled\]/, /issue_comment:\n\s+types: \[created\]/, /reaction: eyes/, /^permissions:\n\s+contents: read\n\s+issues: read$/m,
    /^imports:\n\s+- uses: shared\/skraft-prd-slicer-core\.md$/m, /^engine: copilot$/m]) {
    assert.match(frontmatter, pattern)
  }
  assert.doesNotMatch(frontmatter, /slash_command|label_command|safe-outputs|pre-agent-steps/)
  assert.match(core, /^import-schema:\n\s+skraft-server-url:[\s\S]*default: https:\/\/github\.com[\s\S]*skraft-repository:[\s\S]*default: SebastienDegodez\/skraft-plugin/m)
  assert.doesNotMatch(core, /^(on|engine):/m, 'the triggers and the engine belong to the importing workflow')
  assert.doesNotMatch(core, /apm\.md|apm-action/)
  assert.match(core, /cp -R \.skraft\/skraft-plugin\/plugins\/skraft-backlog\/skills\/\. \.github\/skills\//)
  for (const skill of ['backlog-slicing', 'sprint-planning', 'issue-refinement', 'story-elaboration', 'planning-review-criteria', 'backlog-review-lenses']) {
    assert.ok(existsSync(join(root, 'skills', skill, 'SKILL.md')), skill)
  }
  assert.ok(existsSync(join(root, 'skills/backlog-review-lenses/scripts/review-verdict.mjs')))
  for (const text of [frontmatter, core]) assert.ok([...text.matchAll(/ref: v(\S+)/g)].every(([, pin]) => pin === version), 'the checked-out release is this one')
  assert.match(core, /jobs:\n\s+skraft-prd-slicer:[\s\S]*permissions:\n\s+contents: write\n\s+issues: write/)
  assert.match(core, /^permissions:\n\s+contents: read\n\s+issues: read$/m)
  const manifest = read('aw.yml')
  assert.match(manifest, /- workflows\/skraft-prd-slicer\.md/)
  assert.match(manifest, /name: skraft:prd-slicer/)
})
