import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, delivered, lightDesigner, MAP, MERGED_MAP, story } from '../delivery-run/support.mjs'
import { createQuestionComments } from '../../../../plugins/skraft-framework/engine/application/publish/question-comments-usecase.mjs'

const NEW_ADR = 'docs/adr/adr-002-card-payments.md'
const PROPOSED = '---\nstatus: Proposed\nratified_by: null\ndecision: Charge cards through the payment gateway\n---\n\n# Card payments\n\n**Status:** Proposed\n'
const citing = (header) => ({ ...header, adrs: [NEW_ADR], criteria: [{ id: 'AC-1', components: ['api'], adrs: [NEW_ADR] }] })

/** A delivery of story 42 whose brief is not merged yet: it waits for a design before it commits anything. @param {string | undefined} mode @param {object} [options] */
const waitingDelivery = async (mode, options = {}) => {
  const delivery = await delivered({ [MAP]: MERGED_MAP }, { tracked: ['README.md', BRIEF], mode, ...PUBLISHING, agents: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })], ...options })
  assert.equal(delivery.outcome.code, 'architecture-wait', delivery.outcome.reason)
  return { ...delivery, follow: () => createQuestionComments(delivery.deps).follow() }
}

const QUESTION = /^<!-- skraft:question:v1 branch=deliver\/issue-42 key=(\S+) -->$/m
const questions = (comments) => comments.filter(({ body }) => QUESTION.test(body))

test('in CI a run asks each question in a comment of its own: on its issue before it commits anything, then on its draft pull request, and marks each answered once it is', async () => {
  const delivery = await waitingDelivery('ci')
  const { host } = delivery

  const asked = await delivery.follow()

  const [onIssue, ...others] = questions(host.codeHost.comments)
  assert.deepEqual([asked, others, host.codeHost.pullRequests], [{ ok: true, slug: 'issue-42', on: 'issue', url: onIssue.url, code: null, reason: `asked on #42: ${onIssue.url}` }, [], []])
  assert.equal(onIssue.number, 42)
  assert.ok(onIssue.body.startsWith('<!-- skraft:question:v1 branch=deliver/issue-42 key=design_wait-1 -->\n\n### A decision waits on you\n\nskraft waits on a person before it commits anything; answer in one comment on this issue.\n\n**The question**\n\n> Delivery of #42 waits for a design: '), onIssue.body)
  assert.ok(onIssue.body.includes(['**Your answers**', '', '| Answer | Effect |', '| --- | --- |',
    '| `RESUME` | reads the merged base again, once a design run merged a brief for the story |', '| `CONTINUE` | delivers on a light design instead |', '| `STOP` | ends the run |', '',
    '**Reply in one comment:**', '```text', '/skraft-answer RESUME', '```', '', '<sub>Key: `design_wait-1`</sub>', ''].join('\n')), onIssue.body)
  // The question is the run's journal's, and its branch is on the remote for the job that resumes it.
  assert.deepEqual(host.events().filter(({ type }) => type === 'question.posted').map(({ key, on, number, url }) => [key, on, number, url]), [['design_wait-1', 'issue', 42, onIssue.url]])
  assert.equal(host.codeHost.remote[host.codeHost.branch], host.codeHost.tip)

  // Followed again, the question already asked is not asked twice.
  assert.equal((await delivery.follow()).reason, `already asked: ${onIssue.url}`)
  assert.equal(questions(host.codeHost.comments).length, 1)

  // A person answers CONTINUE; the light design wrote an ADR, which a person reads on the draft.
  const [wait] = host.events().filter(({ type }) => type === 'question.asked')
  assert.equal((await delivery.decide({ key: wait.key, answer: 'CONTINUE' })).ok, true)
  assert.equal((await delivery.run()).code, 'light-design-review')
  const review = await delivery.follow()

  const [draft] = host.codeHost.pullRequests
  const [onDraft] = questions(host.codeHost.pullRequestComments)
  assert.deepEqual([review.on, draft.draft, onDraft.number], ['pull-request', true, draft.number])
  assert.ok(onDraft.body.startsWith('<!-- skraft:question:v1 branch=deliver/issue-42 key=light_design_review-1 -->\n\n### A decision waits on you\n\nskraft waits on a person; answer in one comment on this pull request.\n'), onDraft.body)
  assert.match(onDraft.body, /^REVISE takes your corrections after it, on its line or the next ones: `\/skraft-answer REVISE <your corrections>`\.$/m)
  const [answered] = questions(host.codeHost.comments)
  assert.ok(answered.body.startsWith('<!-- skraft:question:v1 branch=deliver/issue-42 key=design_wait-1 -->\n\n### Question answered\n\n**Recorded answer:** `CONTINUE`\n\n<details>\n<summary>The question as it was asked</summary>\n'), answered.body)
  assert.doesNotMatch(answered.body, /\/skraft-answer/)
  assert.deepEqual(host.events().filter(({ type }) => type === 'question.marked').map(({ key }) => key), ['design_wait-1'])
})

test('a developer\'s run asks no question in a comment: the developer is asked in their own host', async () => {
  const delivery = await waitingDelivery(undefined)

  assert.deepEqual(await delivery.follow(), { ok: true, slug: 'issue-42', on: null, url: null, code: null, reason: 'issue-42 was not started in CI: its questions are asked in the developer\'s host' })
  assert.deepEqual([delivery.host.codeHost.comments, delivery.host.codeHost.pullRequests], [[], []])
})

test('in CI a question is posted only where the repository consented to publish: the job is told, and nothing is written', async () => {
  const delivery = await waitingDelivery('ci', { config: { publish: { ...PUBLISHING.config.publish, pullRequest: false } } })

  assert.deepEqual(await delivery.follow(), { ok: false, slug: 'issue-42', on: null, url: null, code: 'publication-not-consented', reason: 'skraft-config.json does not set publish.pullRequest to true: a CI run asks nothing in a comment without that consent' })
  assert.deepEqual([delivery.host.codeHost.comments, delivery.host.codeHost.remote], [[], {}])
})

test('in CI a question is not asked on the issue while the run\'s branch is not on the remote: the job that reads the reply could not resume it', async () => {
  const delivery = await waitingDelivery('ci')
  delivery.host.codeHost.fails = { push: 'git push was refused' }

  const asked = await delivery.follow()

  assert.deepEqual([asked.ok, asked.code, asked.on], [false, 'not-pushed', null])
  assert.deepEqual([delivery.host.codeHost.comments, delivery.host.events().filter(({ type }) => type === 'question.posted')], [[], []])
  delivery.host.codeHost.fails = {}
  assert.equal((await delivery.follow()).on, 'issue')
})

test('a new question mentions the assignees of where it is asked, else the owners of the CODEOWNERS catch-all, else no one', async () => {
  const notify = /^(.+) a decision awaits your answer below\.$/m
  const assigned = await waitingDelivery('ci')
  assigned.host.codeHost.assigned = { 42: ['alice', 'bob'] }
  await assigned.follow()
  assert.equal(notify.exec(questions(assigned.host.codeHost.comments)[0].body)?.[1], '@alice @bob')

  const owned = await waitingDelivery('ci', { files: { ...PUBLISHING.files, '.github/CODEOWNERS': '# owners\ndocs/ @acme/writers\n* @acme/platform @carol\n' } })
  await owned.follow()
  assert.equal(notify.exec(questions(owned.host.codeHost.comments)[0].body)?.[1], '@acme/platform @carol')

  const nobody = await waitingDelivery('ci')
  await nobody.follow()
  assert.doesNotMatch(questions(nobody.host.codeHost.comments)[0].body, notify)
})

test('a story written in French is asked and answered in French, the engine\'s question quoted as it is', async () => {
  const french = story(42, { title: 'Paiement par carte', body: 'En tant que client, je veux voir le reçu de mon paiement dans la page de la commande afin de le garder.\nAC-1 : le reçu est visible.' })
  const delivery = await waitingDelivery('ci', { issue: french, files: { ...PUBLISHING.files, '.github/CODEOWNERS': '* @acme/platform\n' } })
  const { host } = delivery

  await delivery.follow()

  const [asked] = questions(host.codeHost.comments)
  assert.ok(asked.body.startsWith('<!-- skraft:question:v1 branch=deliver/issue-42 key=design_wait-1 -->\n\n@acme/platform une décision attend votre réponse ci-dessous.\n\n### Une décision vous attend\n\nskraft attend une personne avant de committer quoi que ce soit ; répondez en un seul commentaire sur cette issue.\n\n**La question**\n\n> Delivery of #42 waits for a design: '), asked.body)
  assert.ok(asked.body.includes('**Vos réponses**\n\n| Réponse | Effet |\n| --- | --- |\n| `RESUME` | relit la base fusionnée, une fois qu’un run de design a fusionné un brief pour la story |\n| `CONTINUE` | livre plutôt sur un design léger |\n| `STOP` | arrête le run |\n\n**Répondez en un seul commentaire :**\n```text\n/skraft-answer RESUME\n```\n\n<sub>Clé : `design_wait-1`</sub>\n'), asked.body)

  const [wait] = host.events().filter(({ type }) => type === 'question.asked')
  await delivery.decide({ key: wait.key, answer: 'CONTINUE' })
  await delivery.run()
  await delivery.follow()
  assert.ok(questions(host.codeHost.comments)[0].body.includes('### Question répondue\n\n**Réponse enregistrée :** `CONTINUE`\n\n<details>\n<summary>La question telle qu’elle a été posée</summary>'))
})
