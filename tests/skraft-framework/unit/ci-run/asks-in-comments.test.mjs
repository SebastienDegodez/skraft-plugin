import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, API, finding, lenses, says } from '../support/pipeline-host.mjs'
import { architect, designHost, InMemoryArchitectureForge, InMemoryArchitectureRepository, PUBLISHING, story as designedStory } from '../design-run/support.mjs'
import { BRIEF, briefText, delivered, deliveredToReview, headerOf, lightDesigner, MAP, merged, MERGED_MAP, story } from '../delivery-run/support.mjs'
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
  assert.ok(onIssue.body.startsWith('<!-- skraft:question:v1 branch=deliver/issue-42 key=design_wait-1 -->\n\n### A decision waits on you\n\nskraft waits on a person before it commits anything; answer in one comment on this issue.\n\n**The question**\n\nThe delivery of #42 waits for a design: '), onIssue.body)
  assert.match(onIssue.body, /^Run a design of #42 and merge its pull request, then answer RESUME\.$/m)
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
  assert.match(onDraft.body, /^The light design wrote `[^`]+\.md`\.$/m)
  assert.ok(onDraft.body.includes('**ADRs it wrote**\n\n| ADR | Decision |\n| --- | --- |\n| docs/adr/adr-002-card-payments.md | Charge cards through the payment gateway |\n'), onDraft.body)
  assert.match(onDraft.body, /^REVISE takes your corrections after it, on its line or the next ones: `\/skraft-answer REVISE <your corrections>`\.$/m)
  const [answered] = questions(host.codeHost.comments)
  assert.ok(answered.body.startsWith('<!-- skraft:question:v1 branch=deliver/issue-42 key=design_wait-1 -->\n\n### Question answered\n\n**Recorded answer:** `CONTINUE`\n\n<details>\n<summary>The question as it was asked</summary>\n'), answered.body)
  assert.doesNotMatch(answered.body, /\/skraft-answer/)
  assert.deepEqual(host.events().filter(({ type }) => type === 'question.marked').map(({ key }) => key), ['design_wait-1'])
})

test('in CI a design refreshed before it designed anything still asks on its issue: its branch, fast-forwarded to the new base, holds nothing of its own', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  // Git fast-forwards a branch that holds no commit of its own: HEAD becomes the base's tip.
  design.repository.brings = async () => {
    host.git.locate('.').repo.history.push({ sha: 'main-2', subject: 'on main', body: '', files: [] })
    return 'main-2'
  }
  await design.start({ issue: 42, mode: 'ci' })
  const stuck = (/** @type {string} */ summary) => agent({ result: { status: 'blocked', summary } })(host)
  host.agentRunner.behaviours.push(agent()(host), stuck('No component takes the payment yet.'))
  assert.equal((await design.run()).code, 'blocked')
  assert.equal((await createQuestionComments(design.deps).follow()).on, 'issue')
  await design.decide({ answer: 'REFRESH' })
  host.agentRunner.behaviours.push(agent()(host), stuck('No one decided who owns a refund.'))

  assert.equal((await design.run()).code, 'blocked')
  const asked = await createQuestionComments(design.deps).follow()

  assert.deepEqual(host.events().filter(({ type }) => type === 'run.refreshed').map(({ from, to }) => [from, to]), [['root-0', 'main-2']])
  assert.deepEqual([asked.ok, asked.on, host.codeHost.pullRequests], [true, 'issue', []], asked.reason)
  assert.deepEqual(host.events().filter(({ type }) => type === 'question.posted').map(({ key, on, number }) => [key, on, number]), [['design-1', 'issue', 42], ['design-2', 'issue', 42]])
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

test('a new question mentions the assignees of where it is asked, else the owners of the CODEOWNERS catch-all on a forge that reads that file, else no one', async () => {
  const notify = /^(.+) a decision awaits your answer below\.$/m
  const assigned = await waitingDelivery('ci')
  assigned.host.codeHost.assigned = { 42: ['alice', 'bob'] }
  await assigned.follow()
  assert.equal(notify.exec(questions(assigned.host.codeHost.comments)[0].body)?.[1], '@alice @bob')

  const owned = await waitingDelivery('ci', { files: { ...PUBLISHING.files, '.github/CODEOWNERS': '# owners\ndocs/ @acme/writers\n* @acme/platform @carol\n' } })
  await owned.follow()
  assert.equal(notify.exec(questions(owned.host.codeHost.comments)[0].body)?.[1], '@acme/platform @carol')

  const elsewhere = await waitingDelivery('ci', { files: { ...PUBLISHING.files, '.github/CODEOWNERS': '* @acme/platform\n' } })
  elsewhere.host.codeHost.ownersFile = null
  await elsewhere.follow()
  assert.doesNotMatch(questions(elsewhere.host.codeHost.comments)[0].body, notify)

  const nobody = await waitingDelivery('ci')
  await nobody.follow()
  assert.doesNotMatch(questions(nobody.host.codeHost.comments)[0].body, notify)
})

test('a story written in French is asked and answered in French, the facts of its question too', async () => {
  const french = story(42, { title: 'Paiement par carte', body: 'En tant que client, je veux voir le reçu de mon paiement dans la page de la commande afin de le garder.\nAC-1 : le reçu est visible.' })
  const delivery = await waitingDelivery('ci', { issue: french, files: { ...PUBLISHING.files, '.github/CODEOWNERS': '* @acme/platform\n' } })
  const { host } = delivery

  await delivery.follow()

  const [asked] = questions(host.codeHost.comments)
  assert.ok(asked.body.startsWith('<!-- skraft:question:v1 branch=deliver/issue-42 key=design_wait-1 -->\n\n@acme/platform une décision attend votre réponse ci-dessous.\n\n### Une décision vous attend\n\nskraft attend une personne avant de committer quoi que ce soit ; répondez en un seul commentaire sur cette issue.\n\n**La question**\n\nLa livraison de #42 attend un design : '), asked.body)
  assert.match(asked.body, /^Lancez un design de #42 et fusionnez sa pull request, puis répondez RESUME\.$/m)
  assert.ok(asked.body.includes('**Vos réponses**\n\n| Réponse | Effet |\n| --- | --- |\n| `RESUME` | relit la base fusionnée, une fois qu’un run de design a fusionné un brief pour la story |\n| `CONTINUE` | livre plutôt sur un design léger |\n| `STOP` | arrête le run |\n\n**Répondez en un seul commentaire :**\n```text\n/skraft-answer RESUME\n```\n\n<sub>Clé : `design_wait-1`</sub>\n'), asked.body)

  const [wait] = host.events().filter(({ type }) => type === 'question.asked')
  await delivery.decide({ key: wait.key, answer: 'CONTINUE' })
  await delivery.run()
  await delivery.follow()
  assert.ok(questions(host.codeHost.comments)[0].body.includes('### Question répondue\n\n**Réponse enregistrée :** `CONTINUE`\n\n<details>\n<summary>La question telle qu’elle a été posée</summary>'))
})

test('in CI a delivery whose issue changed since its brief was designed names that brief, in the story\'s language', async () => {
  const designedFrom = story(42, { body: 'AC-1: the receipt is visible.' })
  const french = story(42, { title: 'Paiement par carte', body: 'En tant que client, je veux voir le reçu de mon paiement dans la page de la commande afin de le garder.\nAC-1 : le reçu est affiché.' })
  for (const [issue, line] of [[undefined, `The issue of #42 changed since its brief \`${BRIEF}\` was designed.`], [french, `L’issue #42 a changé depuis la conception de son brief \`${BRIEF}\`.`]]) {
    const delivery = await delivered(merged({ [BRIEF]: briefText(headerOf({}, designedFrom)) }), { mode: 'ci', ...PUBLISHING, ...(issue === undefined ? {} : { issue }) })
    assert.equal(delivery.outcome.code, 'architecture-refresh', delivery.outcome.reason)

    await createQuestionComments(delivery.deps).follow()

    const body = lastAsked(delivery.host)
    assert.ok(body.includes(`\n\n${line}\n`), body)
    assert.ok(body.includes('/skraft-answer KEEP'), body)
  }
})

test('in CI a review at its ceiling asks a person in a comment, as a blocked step does: its question is the run\'s, not the draft\'s', async () => {
  const design = designHost(PUBLISHING)
  await design.start({ issue: 42, mode: 'ci' })
  const { host } = design
  host.agentRunner.behaviours.push(agent()(host), ...Array.from({ length: 3 }, () => architect({ adrs: [] })(host)))
  const fails = says('consistency', 'fail', [finding('F1', 'medium', 'the receipt is named twice', { location: 'docs/architecture/runs/issue-42/42-card-checkout.md:1' })])
  host.agentRunner.review = lenses({ consistency: [fails, fails, fails] })
  const waiting = await design.run()
  assert.equal(waiting.code, 'review-ceiling', waiting.reason)
  const [ceiling] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'review-ceiling')

  await createQuestionComments(design.deps).follow()

  const asked = lastAsked(host)
  assert.ok(asked.startsWith(`<!-- skraft:question:v1 branch=design/issue-42 key=${ceiling.key} -->`), asked)
  assert.match(asked, /^\| `ACCEPT` \| /m)
  assert.ok(asked.includes(`<sub>Key: \`${ceiling.key}\`</sub>`), asked)
  assert.deepEqual(host.events().filter(({ type }) => type === 'question.posted').map(({ key }) => key), [ceiling.key])
})

/** The body of the comment that asks the question a run waits on now. @param {any} host */
const lastAsked = (host) => [...host.codeHost.comments, ...host.codeHost.pullRequestComments].filter(({ body }) => body.startsWith('<!-- skraft:question:v1 ')).at(-1).body

test('a question\'s comment lays out what it is about: the stories the architect cannot design, in the story\'s language, a blocked step and what it left, a REFRESH Git stopped on a conflict, the other open designs that change the same contexts, the scenarios to read', async () => {
  const blockedStory = designHost(PUBLISHING)
  await blockedStory.start({ issue: 42, mode: 'ci' })
  blockedStory.host.agentRunner.behaviours.push(agent()(blockedStory.host), architect({ adrs: [], blocked: { 42: 'No one decided who owns a refund:\nthe shop or payments.' } })(blockedStory.host))
  assert.equal((await blockedStory.run()).code, 'architecture-blocked')
  await createQuestionComments(blockedStory.deps).follow()
  assert.ok(lastAsked(blockedStory.host).includes('**The question**\n\nThe architect cannot design these stories:\n- #42: No one decided who owns a refund: the shop or payments.\n\nGo on without them, or stop.'), lastAsked(blockedStory.host))

  const french = designHost({ ...PUBLISHING, forge: new InMemoryArchitectureForge({ issues: [designedStory(42, { title: 'Paiement par carte', body: 'En tant que client, je veux voir le reçu de mon paiement afin de le garder.\nAC-1 : le reçu est visible.' })] }) })
  await french.start({ issue: 42, mode: 'ci' })
  french.host.agentRunner.behaviours.push(agent()(french.host), architect({ adrs: [], blocked: { 42: 'Il manque la décision métier.' } })(french.host))
  assert.equal((await french.run()).code, 'architecture-blocked')
  await createQuestionComments(french.deps).follow()
  assert.ok(lastAsked(french.host).includes('**La question**\n\nL’architecte ne peut pas concevoir ces stories :\n- #42 : Il manque la décision métier.\n\nContinuez sans elles, ou arrêtez.'), lastAsked(french.host))
  assert.match(lastAsked(french.host), /^\| `CONTINUE` \| continue sans les stories bloquées \|$/m)

  const blockedStep = designHost(PUBLISHING)
  await blockedStep.start({ issue: 42, mode: 'ci' })
  blockedStep.host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'The story names no payment provider.' } })(blockedStep.host))
  assert.equal((await blockedStep.run()).code, 'blocked')
  await createQuestionComments(blockedStep.deps).follow()
  assert.ok(lastAsked(blockedStep.host).includes('**The question**\n\n**What blocks `research`** — solution-researcher cannot go on.\n\n**What `research` left (1)**\n- The story names no payment provider.\n'), lastAsked(blockedStep.host))

  const conflicted = designHost({ ...PUBLISHING, repository: new InMemoryArchitectureRepository({ takes: 'conflict' }) })
  await conflicted.start({ issue: 42, mode: 'ci' })
  conflicted.host.agentRunner.behaviours.push(agent()(conflicted.host), agent({ result: { status: 'blocked', summary: 'No component takes the payment yet.' } })(conflicted.host))
  assert.equal((await conflicted.run()).code, 'blocked')
  await conflicted.decide({ answer: 'REFRESH' })
  await conflicted.run()
  await createQuestionComments(conflicted.deps).follow()
  const conflict = lastAsked(conflicted.host)
  assert.ok(conflict.includes('**The question**\n\nREFRESH could not take the base branch into this run\'s branch: Git stopped on a conflict and undid the merge. Merge the base branch into the branch yourself, then answer REFRESH again.\n'), conflict)
  assert.match(conflict, /^\| `REFRESH` \| takes the base branch as it is now and designs again from its first step, in this run \|$/m)
  assert.ok(conflict.includes('```text\n/skraft-answer REFRESH\n```'), conflict)

  const tactical = (/** @type {string} */ context) => `docs/architecture/contexts/${context}/tactical-design.md`
  const beside = designHost({ ...PUBLISHING, repository: new InMemoryArchitectureRepository({ others: [{ branch: 'design/epic-7', paths: [tactical('checkout'), tactical('billing')] }, { branch: 'design/issue-8', paths: [tactical('shipping')] }] }) })
  await beside.start({ issue: 42, mode: 'ci' })
  beside.host.agentRunner.behaviours.push(agent()(beside.host), architect({ also: { [tactical('checkout')]: '# Checkout\n', [tactical('billing')]: '# Billing\n' } })(beside.host))
  assert.equal((await beside.run()).code, 'architecture-concurrent')
  await createQuestionComments(beside.deps).follow()
  const concurrent = lastAsked(beside.host)
  assert.ok(concurrent.includes('**The question**\n\nOther open design branches change bounded contexts this design changes:\n- `design/epic-7`: `checkout`, `billing`\n\nPublish this design beside them, or stop and design again once they are merged.'), concurrent)
  assert.match(concurrent, /^\| `CONTINUE` \| publishes this design anyway \|$/m)

  const delivery = await deliveredToReview({ mode: 'ci', base: { [MAP]: '# Context map\n' }, before: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })] })
  const [review] = delivery.host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'light-design-review')
  await delivery.decide({ key: review.key, answer: 'APPROVED' })
  delivery.host.deps.human.scenarioReviews = [null]
  assert.equal((await delivery.run()).code, 'scenario-review')
  await createQuestionComments(delivery.deps).follow()
  const scenarios = lastAsked(delivery.host)
  assert.match(scenarios, /^\*\*The story's scenarios \(\d+\)\*\*\n\n\| # \| Scenario \| Component \| Tags \|\n\| --- \| --- \| --- \| --- \|\n\| S1 \| /m)
  // A tag is written as code: no @ in a comment mentions anyone.
  assert.match(scenarios, /^\| S1 \| [^|]+ \| [^|]+ \| `@[\w-]+`(?: `@[\w-]+`)* \|$/m)
  assert.match(scenarios, /^\*\*The order DELIVER makes them pass in\*\*\n1\. S1/m)
  assert.match(scenarios, /^\*\*Their red:\*\* \S+ `test\(issue-42\): acceptance of the card payment` — `tests\/Acceptance\/CheckoutAcceptanceTests\.cs`$/m)
})

test('the comment that asks where the contracts live says what each answer does, in the story\'s language', async () => {
  const components = [API, { ...API, name: 'web', root: 'web' }]
  const waiting = async (/** @type {object} */ options) => {
    const design = designHost({ ...PUBLISHING, components, ...options })
    await design.start({ issue: 42, mode: 'ci' })
    assert.equal((await design.run()).code, 'contracts-location')
    await createQuestionComments(design.deps).follow()
    return lastAsked(design.host)
  }

  const english = await waiting({})
  assert.ok(english.includes('**The question**\n\nWhere do the contracts between the components live (OpenAPI, AsyncAPI, Arazzo)? AGENTS.md does not say it.'), english)
  assert.match(english, /^\| your instruction, in your own words \| the folder you name keeps them, such as \.\.\/shop-contracts \|$/m)
  assert.match(english, /^\| `BESIDE` \| keeps the contracts in docs\/contracts\/, beside docs\/architecture\/ \|$/m)
  assert.ok(english.includes('```text\n/skraft-answer BESIDE\n```'), english)

  const french = await waiting({ forge: new InMemoryArchitectureForge({ issues: [designedStory(42, { title: 'Paiement par carte', body: 'En tant que client, je veux voir le reçu de mon paiement dans la page de la commande afin de le garder.\nAC-1 : le reçu est visible.' })] }) })
  assert.ok(french.includes('**La question**\n\nOù vivent les contrats entre les composants (OpenAPI, AsyncAPI, Arazzo) ? AGENTS.md ne le dit pas.'), french)
})
