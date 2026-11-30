import { GATE_NAMES } from '../evidence/gate-names.mjs'
import { normalizeRelative } from './relative-path.mjs'
import { mergePatch } from './merge-patch.mjs'
import { PLUGIN_DEFAULTS } from './model-assignment.mjs'
import { modelSettingsOf, unrankedFamilies } from './model-settings.mjs'
import { CONSENT_KEYS, CONSENT_VERSIONS } from '../decisions/consents.mjs'
import { FORGES } from './forge.mjs'
import { defaultMocking, infrastructureOf } from './infrastructure-policy.mjs'

export { HOSTS } from './model-assignment.mjs'

/**
 * `skraft-deliver-config.json`: components, each with its root, stack, source and test paths and
 * commands; the forge; which model family
 * each agent runs on and what each family runs on each host. A command the developer wrote is
 * used as written; nothing here fills in a default. `contractTesting` is off unless the
 * developer turns it on; the review's contract lens reads it.
 *
 * The configuration is four layers, each a JSON Merge Patch (RFC 7386) on the ones before it:
 * the plugin's defaults, the developer's `~/.skraft-deliver/config.json`, the team's
 * `skraft-deliver-config.json`, the developer's `skraft-deliver-config.local.json`; the consents the
 * developer's own file keeps for this repository are read between the last two. Only the team's
 * file holds components. No file names a workflow: the run follows `.skraft-deliver/pipeline.skraft.dot` when the
 * repository ejected it.
 *
 * @typedef {'dotnet' | 'java' | 'python' | 'typescript' | 'javascript' | 'react'} Stack
 * @typedef {{
 *   name: string, root: string, stack: Stack,
 *   paths: { src: string[], tests: string[] },
 *   commands: Record<string, string>,
 *   baseBranch: string | null,
 *   mocking: { strategy: 'microcks' | 'inprocess' },
 *   contractTesting: boolean,
 *   bdd: boolean | null,
 *   bddPaths: BddPair[],
 *   infrastructure: import('./infrastructure-policy.mjs').Infrastructure,
 * }} Component
 *   root is relative to the working copy, normalised (`.`, `services/api`, `../payment-web`).
 *   paths are relative to root, normalised; `['.']` (the whole root) when the file names none,
 *   or an empty list (`skraft init` on a project with no tests folder yet).
 *   infrastructure: the rows of its tests' infrastructure policy the component overrides, {} when
 *   it overrides none.
 * @typedef {{ runner: string | null, features: string, steps: string | null }} BddPair
 *   Where a story's scenarios are written, and where the definitions that bind them live, both
 *   relative to the component root. A component declares one pair per runner: the binding scope is
 *   the runner's, so a definition of another pair binds no step of this one.
 *   steps null: the scenarios are written and nothing is asked of them, so no runner reads them.
 *   bdd null: nobody has decided. The engine invents no folder — one nobody chose is one the
 *   runner may never read — so a run is refused until `skraft init` detects the pairs or
 *   `/skraft-init` asks for them.
 * @typedef {import('./model-assignment.mjs').Host} Host
 * @typedef {import('./model-assignment.mjs').Models} Models
 * @typedef {import('./model-assignment.mjs').Assign} Assign
 * @typedef {import('./forge.mjs').Forge} Forge
 * @typedef {{ baseBranch: string | null, forge: Forge | null, publish: Publish, models: Models, assign: Assign, configurationConfirmed: boolean }} Settings
 *   forge: the forge the developer named, null to take the one the Git remote's host names.
 *   configurationConfirmed: a person confirmed, once, that runs of this working copy start with
 *   its configuration; kept in the developer's own skraft-deliver-config.local.json only.
 * @typedef {{ visuals: boolean | null, pullRequest: boolean | null, reviewComment: boolean | null, draft: boolean, questionVersions: Record<import('../decisions/consents.mjs').ConsentKey, number> }} Publish
 *   visuals: whether the run may show a front end's screenshots in the pull request; pullRequest:
 *   whether it may push the branch, open or update its pull request and keep its progress on its
 *   story's issue; reviewComment: whether `skraft review --pr --publish` may keep one comment on the
 *   pull request it reviews; each null until the developer answers its consent question once.
 *   questionVersions: the version of the question each answer was given to, 1 when the file
 *   names none. draft: a pull request skraft opens is a draft, true unless the file says false.
 *   models, assign: the four layers merged.
 * @typedef {Settings & { components: Component[] }} SkraftConfig
 * @typedef {{ file: string, errors: string[] }} InvalidFile
 * @typedef {{ ok: true, present: boolean, config: SkraftConfig, raw: Record<string, unknown>, local: Record<string, unknown> }} ValidConfig
 *   present: whether skraft-deliver-config.json exists; raw: the object it holds, {} when absent; local:
 *   the object skraft-deliver-config.local.json holds, {} when absent.
 * @typedef {ValidConfig | { ok: false, errors: string[] }} ConfigReading
 * @typedef {ValidConfig | { ok: false, invalid: InvalidFile[] }} LayeredReading
 * @typedef {{ user?: string | null, team: string | null, local?: string | null, repository?: string | null }} ConfigTexts
 *   each file's content, null when the file is absent; repository: the working copy's, `<host>/<path>`,
 *   whose answers the developer's own file keeps under repositories.
 */

export const CONFIG_FILE = 'skraft-deliver-config.json'
/** The developer's own layer beside the team's file, never committed. */
export const LOCAL_CONFIG_FILE = 'skraft-deliver-config.local.json'

/** The packages the developer installs for the project's REPL library: listed in `.gitignore`, never committed. */
export const REPL_PACKAGES = '/.repl/node_modules/'

/**
 * Where the REPL journals the programs of its live kernels, so that a server killed mid-run leaves
 * them findable: the engine's, outside any run's tracking folder, never an agent's write.
 */
export const REPL_ORPHANS = '.copilot-tracking/skraft-repl'

/** Every line setup lists in the working copy's `.gitignore`. */
export const SETUP_IGNORES = Object.freeze([LOCAL_CONFIG_FILE, REPL_PACKAGES])
/** The developer's layer for every working copy, as messages name it. */
export const USER_CONFIG_FILE = '~/.skraft-deliver/config.json'
const MERGED = 'the merged configuration'
export const STACKS = Object.freeze(['dotnet', 'java', 'python', 'typescript', 'javascript', 'react'])
export const MOCKING_STRATEGIES = Object.freeze(['microcks', 'inprocess'])


/** What a pair may name, and nothing else. */
const BDD_KEYS = Object.freeze(['runner', 'features', 'steps'])
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const COMPONENT_KEYS = Object.freeze(['name', 'root', 'stack', 'paths', 'commands', 'baseBranch', 'mocking', 'contractTesting', 'bdd', 'infrastructure'])

/** The keys a component held once, each with what replaces it. */
const GONE_KEYS = Object.freeze({
  __proto__: null,
  mutationReport: 'have the mutation command write its result to the file SKRAFT_MUTATION_RESULT names, or leave its tool\'s report where the tool writes it',
})

/** @param {string} label @param {string} key */
const keyError = (label, key) => (key in GONE_KEYS ? `${label}: ${key} is gone; ${GONE_KEYS[key]}` : `${label}: unknown key ${key} (allowed: ${COMPONENT_KEYS.join(', ')})`)
/** The gates, `e2e` and `mutation`, which the commands of a component may name: the engine runs none of them. */
export const COMMAND_NAMES = Object.freeze([...GATE_NAMES, 'mutation', 'e2e'])
/** What only the team's file holds. */
const TEAM_KEYS = Object.freeze(['components'])
/** What only the developer's skraft-deliver-config.local.json holds. */
export const CONFIRMED_KEY = 'configurationConfirmed'

/** Why a config with no component cannot be checked or gated. */
export const NO_COMPONENT = `${CONFIG_FILE} lists no component; run skraft init to detect them`

/**
 * The team's file, and the developer's beside it when given, over the plugin's defaults.
 * @param {string | null} text the file's content, null when the file is absent
 * @param {string | null} [local] skraft-deliver-config.local.json's content, null when absent
 * @returns {ConfigReading}
 */
export const readConfig = (text, local = null) => {
  const reading = readConfigLayers({ team: text, local })
  return reading.ok ? reading : { ok: false, errors: reading.invalid.flatMap(({ file, errors }) => (file === CONFIG_FILE ? errors : errors.map((error) => `${file}: ${error}`))) }
}

/**
 * The four layers, each checked on its own, then merged and checked as a whole. What the
 * developer's own file keeps for this repository is read over the team's file, as their file
 * beside it is: a consent is one person's answer for one repository, and a CI job keeps its own
 * there, in the job's home, with nothing written in the working copy.
 * @param {ConfigTexts} texts @returns {LayeredReading}
 */
export const readConfigLayers = (texts) => {
  const layers = LAYERS.map((layer) => readLayer(layer, texts[layer.key] ?? null))
  const invalid = layers.filter(({ errors }) => errors.length > 0).map(({ file, errors }) => ({ file, errors }))
  if (invalid.length > 0) return { ok: false, invalid }
  const [user, team, local] = layers.map(({ raw }) => raw)
  return mergedReading({ user, team, own: ownAnswersFor(user, texts.repository ?? null), local })
}

/** Where the developer's own file keeps their answers for one repository (#669). */
export const REPOSITORIES_KEY = 'repositories'

/**
 * The publication consents the developer's own file keeps for this repository, a layer over the
 * rest of their file; null when it keeps none, or no repository is named.
 * @param {Record<string, any> | null} user @param {string | null} repository @returns {Record<string, any> | null}
 */
const ownAnswersFor = (user, repository) => {
  const kept = repository === null ? undefined : user?.[REPOSITORIES_KEY]?.[repository]
  return isRecord(kept) && isRecord(kept.publish) ? { publish: kept.publish } : null
}

/**
 * The developer's own file with one consent kept for one repository, every other key kept.
 * @param {string | null} text @param {string} repository @param {import('../decisions/consents.mjs').ConsentKey} key @param {boolean} value
 */
export const withRepositoryConsent = (text, repository, key, value) => {
  const raw = text === null ? {} : JSON.parse(text)
  const repositories = isRecord(raw[REPOSITORIES_KEY]) ? raw[REPOSITORIES_KEY] : {}
  const own = isRecord(repositories[repository]) ? repositories[repository] : {}
  const publish = JSON.parse(withPublishSetting(own, key, value)).publish
  return `${JSON.stringify({ ...raw, [REPOSITORIES_KEY]: { ...repositories, [repository]: { ...own, publish } } }, null, 2)}\n`
}

/** Why a configuration is refused: each invalid file with its errors. @param {InvalidFile[]} invalid */
export const refusalOf = (invalid) => invalid.map(({ file, errors }) => `${file} is invalid: ${errors.join('; ')}`).join('; ')

/**
 * @typedef {{ key: 'user' | 'team' | 'local', file: string, check: (raw: Record<string, any>, file: string, errors: string[]) => void }} Layer
 * @typedef {{ file: string, raw: Record<string, any> | null, errors: string[] }} ReadLayer
 */

/** @type {ReadonlyArray<Layer>} */
const LAYERS = Object.freeze([
  { key: 'user', file: USER_CONFIG_FILE, check: (raw, file, errors) => checkPersonal(onlyLocal(raw, file, errors), file, errors) },
  { key: 'team', file: CONFIG_FILE, check: (raw, file, errors) => checkTeam(onlyLocal(raw, file, errors), errors) },
  { key: 'local', file: LOCAL_CONFIG_FILE, check: (raw, file, errors) => checkPersonal(raw, file, errors) },
])

/**
 * A layer other than skraft-deliver-config.local.json, refused the key only that file holds.
 * @param {Record<string, any>} raw @param {string} file @param {string[]} errors @returns {Record<string, any>}
 */
const onlyLocal = (raw, file, errors) => {
  if (Object.hasOwn(raw, CONFIRMED_KEY)) errors.push(`${CONFIRMED_KEY} belongs in ${LOCAL_CONFIG_FILE}, never in ${file}`)
  return raw
}

/** @param {Layer} layer @param {string | null} text @returns {ReadLayer} */
const readLayer = ({ file, check }, text) => {
  if (text === null) return { file, raw: null, errors: [] }
  const parsed = parseObject(text, file)
  if (!parsed.ok) return { file, raw: null, errors: parsed.errors }
  /** @type {string[]} */
  const errors = []
  check(parsed.value, file, errors)
  return { file, raw: parsed.value, errors }
}

/** The team's file: every key. @param {Record<string, any>} raw @param {string[]} errors */
const checkTeam = (raw, errors) => {
  reportRank(raw, errors)
  settingsOf(raw, errors)
  reportNamesUsedTwice(componentsOf(raw.components ?? [], errors), errors)
}

/**
 * A developer's own layer: no component, which the team shares.
 * @param {Record<string, any>} raw @param {string} file @param {string[]} errors
 */
const checkPersonal = (raw, file, errors) => {
  for (const key of TEAM_KEYS.filter((key) => Object.hasOwn(raw, key))) errors.push(`${key} belongs in ${CONFIG_FILE}, never in ${file}`)
  reportRank(raw, errors)
  const { components, ...personal } = raw
  settingsOf(personal, errors)
}

/** The keys no file holds, with why. */
const NO_KEYS = Object.freeze([
  ['rank', 'the tier of each family ranks it (economy < standard < frontier)'],
  ['workflow', 'skraft workflow eject copies the pipeline into .skraft-deliver/pipeline.skraft.dot, the only one a run follows'],
])

/** @param {Record<string, any>} raw @param {string[]} errors */
const reportRank = (raw, errors) => {
  for (const [key, why] of NO_KEYS) if (Object.hasOwn(raw, key)) errors.push(`${key} is no key: ${why}`)
}

/**
 * The layers merged over the plugin's defaults, checked as a whole.
 * @param {Record<'user' | 'team' | 'own' | 'local', Record<string, any> | null>} raws null for an absent file; own: the user's answers for this repository
 * @returns {LayeredReading}
 */
const mergedReading = ({ user, team, own, local }) => {
  const merged = /** @type {Record<string, any>} */ ([user, team, own, local].reduce((target, raw) => mergePatch(target, raw ?? {}), PLUGIN_DEFAULTS))
  /** @type {string[]} */
  const errors = []
  const settings = settingsOf(merged, errors)
  const components = componentsOf(merged.components ?? [], errors)
  errors.push(...unrankedFamilies(settings))
  if (errors.length > 0) return { ok: false, invalid: [{ file: MERGED, errors }] }
  return { ok: true, present: team !== null, config: { ...settings, components: /** @type {Component[]} */ (components) }, raw: team ?? {}, local: local ?? {} }
}

/**
 * The repository-wide keys, checked in the order their errors are listed.
 * @param {Record<string, any>} raw @param {string[]} errors @returns {Settings}
 */
const settingsOf = (raw, errors) => ({
  baseBranch: optionalRef(raw.baseBranch, 'baseBranch', errors),
  forge: forgeNamed(raw.forge, errors),
  publish: publishOf(raw.publish, errors),
  ...modelSettingsOf(raw, errors),
  configurationConfirmed: confirmedOf(raw[CONFIRMED_KEY], errors),
})

/** @param {unknown} forge @param {string[]} errors @returns {Forge | null} the forge the file names, null when it names none */
const forgeNamed = (forge = null, errors) => {
  if (forge === null || FORGES.includes(/** @type {Forge} */ (forge))) return /** @type {Forge | null} */ (forge)
  errors.push(`forge must be "${FORGES.join('" or "')}"`)
  return null
}

/** @param {unknown} confirmed @param {string[]} errors */
const confirmedOf = (confirmed = false, errors) => {
  if (typeof confirmed !== 'boolean') errors.push(`${CONFIRMED_KEY} must be true or false`)
  return confirmed === true
}

/**
 * skraft-deliver-config.local.json's text once a person confirmed the configuration, every other key kept.
 * @param {Record<string, unknown>} raw the object read from the file ({} when absent)
 */
export const withConfirmedConfiguration = (raw) => `${JSON.stringify({ ...raw, [CONFIRMED_KEY]: true }, null, 2)}\n`

const PUBLISH_KEYS = Object.freeze(['visuals', 'pullRequest', 'reviewComment', 'draft'])

/** @param {unknown} publish @param {string[]} errors @returns {Publish} */
const publishOf = (publish = {}, errors) => {
  if (!isRecord(publish) || !isPublish(publish)) {
    errors.push(`publish must be an object of ${PUBLISH_KEYS.slice(0, -1).join(', ')} and ${PUBLISH_KEYS.at(-1)}, each true or false`)
    return publishFrom({})
  }
  if (publish.questionVersions === undefined || isQuestionVersions(publish.questionVersions)) return publishFrom(publish)
  errors.push(`publish.questionVersions must be an object of ${CONSENT_KEYS.slice(0, -1).join(', ')} and ${CONSENT_KEYS.at(-1)}, each a whole number from 1`)
  return publishFrom({})
}

/**
 * A consent not given yet is null; an answer the file gives no version for answered the first
 * text of its question; a pull request is a draft unless the file says false.
 * @param {Record<string, any>} given @returns {Publish}
 */
const publishFrom = ({ visuals = null, pullRequest = null, reviewComment = null, draft = true, questionVersions = {} }) => ({
  visuals, pullRequest, reviewComment, draft,
  questionVersions: /** @type {Publish['questionVersions']} */ (Object.fromEntries(CONSENT_KEYS.map((key) => [key, questionVersions[key] ?? 1]))),
})

/** Only the keys publish takes, each a boolean but questionVersions. @param {Record<string, unknown>} publish */
const isPublish = (publish) => Object.entries(publish).every(([key, value]) => key === 'questionVersions' || (PUBLISH_KEYS.includes(key) && typeof value === 'boolean'))

/** @param {unknown} versions */
const isQuestionVersions = (versions) => isRecord(versions)
  && Object.entries(versions).every(([key, value]) => CONSENT_KEYS.includes(/** @type {any} */ (key)) && Number.isInteger(value) && /** @type {number} */ (value) >= 1)

/**
 * The file's text with one consent given, and the version of the question it answers, every
 * other key kept.
 * @param {Record<string, unknown>} raw the object read from the file @param {import('../decisions/consents.mjs').ConsentKey} key @param {boolean} value
 */
export const withPublishSetting = (raw, key, value) => {
  const publish = isRecord(raw.publish) ? raw.publish : {}
  const questionVersions = { ...(isRecord(publish.questionVersions) ? publish.questionVersions : {}), [key]: CONSENT_VERSIONS[key] }
  return `${JSON.stringify({ ...raw, publish: { ...publish, [key]: value, questionVersions } }, null, 2)}\n`
}

/**
 * The file's JSON object, or why the text is not one; never the parser's message, which quotes
 * the file and reaches the outcome and the prompts.
 * @param {string} text @param {string} file @returns {{ ok: true, value: Record<string, any> } | { ok: false, errors: string[] }}
 */
const parseObject = (text, file) => {
  let value
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, errors: [`${file} is not JSON`] }
  }
  if (!isRecord(value)) return { ok: false, errors: [`${file} must hold a JSON object`] }
  return { ok: true, value }
}

/** @param {unknown} listed @param {string[]} errors @returns {Array<Component | null>} null for a wrong component */
const componentsOf = (listed, errors) => {
  if (Array.isArray(listed)) return listed.map((entry, index) => componentOf(entry, index, errors))
  errors.push('components must be an array')
  return []
}

/** @param {Array<Component | null>} components @param {string[]} errors */
const reportNamesUsedTwice = (components, errors) => {
  const names = components.flatMap((component) => (component === null ? [] : [component.name]))
  for (const name of new Set(names)) if (names.indexOf(name) !== names.lastIndexOf(name)) errors.push(`component name ${name} is used twice`)
}

/**
 * A component entry being checked: `at` is its place in the list, `label` how errors name it.
 * @typedef {{ entry: Record<string, any>, at: string, label: string, errors: string[] }} ComponentEntry
 */

/**
 * @param {unknown} entry @param {number} index @param {string[]} errors
 * @returns {Component | null}
 */
const componentOf = (entry, index, errors) => {
  const at = `components[${index}]`
  if (!isRecord(entry)) {
    errors.push(`${at} must be an object`)
    return null
  }
  const label = typeof entry.name === 'string' ? `component ${entry.name}` : at
  return checkedComponent({ entry, at, label, errors })
}

/**
 * What is wrong with a component's own fields, checked in the order their errors are listed,
 * before its commands, baseBranch and mocking.
 * @type {ReadonlyArray<(component: ComponentEntry) => void>}
 */
const FIELD_CHECKS = Object.freeze([
  ({ entry, at, errors }) => {
    if (typeof entry.name !== 'string' || !NAME.test(entry.name)) errors.push(`${at}.name must be kebab-case, got ${JSON.stringify(entry.name ?? null)}`)
  },
  ({ entry, label, errors }) => {
    for (const key of Object.keys(entry).filter((key) => !COMPONENT_KEYS.includes(key))) errors.push(keyError(label, key))
  },
  ({ entry, label, errors }) => {
    if (typeof entry.root !== 'string' || entry.root.trim() === '' || isAbsolutePath(entry.root)) errors.push(`${label}: root must be a path relative to the working copy`)
  },
  ({ entry, label, errors }) => {
    if (!STACKS.includes(entry.stack)) errors.push(`${label}: stack must be one of ${STACKS.join(', ')}`)
  },
  ({ entry, label, errors }) => {
    if (entry.contractTesting !== undefined && typeof entry.contractTesting !== 'boolean') errors.push(`${label}: contractTesting must be true or false`)
  },
  ({ entry, label, errors }) => {
  },
  ({ entry, label, errors }) => {
    infrastructureOf(entry.infrastructure, { stack: entry.stack, label }, errors)
  },
])

/**
 * @param {ComponentEntry} component
 * @returns {Component | null} null when one of its fields is wrong
 */
const checkedComponent = (component) => {
  const { entry, label, errors } = component
  const before = errors.length
  for (const check of FIELD_CHECKS) check(component)
  const gherkin = bddOf(entry, label, errors)
  const paths = pathsOf(entry.paths ?? {}, label, errors)
  const commands = commandsOf(entry.commands ?? {}, label, errors)
  const baseBranch = optionalRef(entry.baseBranch, `${label}: baseBranch`, errors)
  const strategy = mockingOf(entry, label, errors)
  if (errors.length > before) return null
  return componentFrom(entry, { paths, commands, baseBranch, strategy, gherkin })
}

/**
 * A component whose fields passed their checks, its root normalised.
 * @param {Record<string, any>} entry
 * @param {{ paths: Component['paths'], commands: Record<string, string>, baseBranch: string | null, strategy: any, gherkin: { bdd: boolean, bddPaths: BddPair[] } }} values
 * @returns {Component}
 */
const componentFrom = (entry, { paths, commands, baseBranch, strategy, gherkin }) => ({
  name: entry.name,
  root: normalizeRelative(entry.root),
  stack: entry.stack,
  paths,
  commands,
  baseBranch,
  mocking: { strategy },
  contractTesting: entry.contractTesting === true,
  ...gherkin,
  ...testsOf(entry),
})

/**
 * How the component's tests are read: the rows of its infrastructure policy it overrides.
 * @param {Record<string, any>} entry
 */
const testsOf = ({ infrastructure = {} }) => ({ infrastructure })

/**
 * @param {Record<string, any>} entry @param {string} label @param {string[]} errors
 * @returns {any} the strategy it names, the stack's default when absent
 */
const mockingOf = ({ mocking, stack }, label, errors) => {
  const fallback = defaultMocking(stack)
  const strategy = isRecord(mocking) ? mocking.strategy ?? fallback : mocking === undefined ? fallback : null
  if (!MOCKING_STRATEGIES.includes(strategy)) errors.push(`${label}: mocking must be { "strategy": "${MOCKING_STRATEGIES.join('" or "')}" }`)
  return strategy
}

/** What `bdd` may be, said as the person has to write it. */
const BDD_SHAPE = 'bdd must be true, false, or a list of { runner, features, steps } whose folders are inside the component root; steps may be left out when nothing binds the scenarios'

/**
 * Whether a component describes its behaviour in Gherkin, and where. A list says both at once,
 * since naming a folder is declaring BDD; `false` declines Gherkin; `true` alone, and no key at
 * all, leave the question open, and a run is refused rather than held to a folder nobody chose.
 * @param {Record<string, any>} entry @param {string} label @param {string[]} errors
 * @returns {{ bdd: boolean | null, bddPaths: BddPair[] }}
 */
const bddOf = ({ bdd }, label, errors) => {
  if (bdd === false) return { bdd: false, bddPaths: [] }
  const pairs = listedPairs(bdd)
  if (pairs !== null) return { bdd: true, bddPaths: pairs }
  if (bdd !== undefined && bdd !== true) errors.push(`${label}: ${BDD_SHAPE}`)
  return { bdd: null, bddPaths: [] }
}

/**
 * The pairs a list names; null when the component names no list, and null when it names one this
 * engine refuses, whose error leaves the question open, as a component that named nothing.
 * @param {unknown} bdd @returns {BddPair[] | null}
 */
const listedPairs = (bdd) => {
  if (!Array.isArray(bdd) || bdd.length === 0) return null
  const pairs = bdd.map(pairOf)
  return pairs.includes(null) ? null : /** @type {BddPair[]} */ (pairs)
}

/**
 * One pair, its folders normalised; null when it names something else, a folder outside the root,
 * or a runner that is no name. `steps` left out: nothing is asked of the scenarios.
 * @param {unknown} entry @returns {BddPair | null}
 */
const pairOf = (entry) => {
  if (!isRecord(entry) || !Object.keys(entry).every((key) => BDD_KEYS.includes(key))) return null
  if (!namesFolders(entry) || !namesRunner(entry)) return null
  return { runner: entry.runner ?? null, features: normalizeRelative(entry.features), steps: innerOrNull(entry.steps) }
}

/** The scenarios' folder is inside the root, and the bindings' too when the pair names one. @param {Record<string, any>} entry */
const namesFolders = ({ features, steps }) => isInnerFolder(features) && (steps === undefined || isInnerFolder(steps))

/** @param {Record<string, any>} entry */
const namesRunner = ({ runner }) => runner === undefined || typeof runner === 'string'

/** @param {unknown} folder @returns {string | null} */
const innerOrNull = (folder) => (folder === undefined ? null : normalizeRelative(/** @type {string} */ (folder)))

/** @param {unknown} value @param {string} label @param {string[]} errors @returns {Record<string, string>} */
const commandsOf = (value, label, errors) => {
  if (!isRecord(value)) {
    errors.push(`${label}: commands must be an object of command lines`)
    return {}
  }
  for (const [name, line] of Object.entries(value)) {
    if (!COMMAND_NAMES.includes(name)) errors.push(`${label}: unknown command ${name} (allowed: ${COMMAND_NAMES.join(', ')})`)
    else if (typeof line !== 'string' || line.trim() === '') errors.push(`${label}: command ${name} must be a non-empty command line`)
  }
  return /** @type {Record<string, string>} */ (value)
}

/** @param {unknown} value @param {string} label @param {string[]} errors @returns {Component['paths']} */
const pathsOf = (value, label, errors) => {
  /** @type {Component['paths']} */
  // Stryker disable next-line StringLiteral: an empty path and `.` both name the component root once joined to it
  const paths = { src: ['.'], tests: ['.'] }
  if (!isRecord(value)) {
    errors.push(`${label}: paths must be { "src": [...], "tests": [...] }`)
    return paths
  }
  for (const key of PATH_KEYS) readPaths(paths, key, value[key], label, errors)
  return paths
}

const PATH_KEYS = /** @type {const} */ (['src', 'tests'])

/**
 * One key of `paths`, kept as `['.']` when absent or empty.
 * @param {Component['paths']} paths @param {'src' | 'tests'} key @param {unknown} listed
 * @param {string} label @param {string[]} errors
 */
const readPaths = (paths, key, listed, label, errors) => {
  if (listed === undefined || (Array.isArray(listed) && listed.length === 0)) return
  if (isFolderList(listed)) paths[key] = listed.map(normalizeRelative)
  else errors.push(`${label}: paths.${key} must list folders inside the component root`)
}

/** One path or pattern or more, each inside the component root: relative, and never naming `..`. @param {unknown} listed */
const isPatternList = (listed) => Array.isArray(listed) && listed.length > 0 && listed.every(isInnerPattern)

/** @param {unknown} pattern */
const isInnerPattern = (pattern) => typeof pattern === 'string' && pattern.trim() !== '' && !isAbsolutePath(pattern) && !pattern.split(/[\\/]/).includes('..')

/** Folders inside a component root: relative, and never above it. @param {unknown} listed @returns {listed is string[]} */
const isFolderList = (listed) => Array.isArray(listed) && listed.every(isInnerFolder)

/** @param {unknown} path */
const isInnerFolder = (path) => typeof path === 'string' && path.trim() !== '' && !isAbsolutePath(path) && !normalizeRelative(path).startsWith('..')

/** @param {unknown} value @param {string} label @param {string[]} errors @returns {string | null} */
const optionalRef = (value, label, errors) => {
  if (value === undefined || value === null) return null
  if (!isRef(value)) {
    errors.push(`${label} must be a git ref, got ${JSON.stringify(value)}`)
    return null
  }
  return value
}

/** `/x`, `\x`, `C:x`: a path that does not start from the working copy. @param {string} path */
export const isAbsolutePath = (path) => /^([\\/]|[A-Za-z]:)/.test(path)

/** A ref git takes as one argument: no space, no leading `-`. @param {unknown} value @returns {value is string} */
export const isRef = (value) => typeof value === 'string' && /^[^\s-][^\s]*$/.test(value)

/** @param {unknown} value @returns {value is Record<string, any>} */
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * The file's text once components are added, every other key kept as it was.
 * @param {Record<string, unknown>} raw the object read from the file ({} when absent)
 * @param {Array<Record<string, unknown>>} components the components to list, in order
 */
export const writeConfig = (raw, components) => configText({ ...raw, components })

/** A configuration file's text: the object, two spaces deep, ending with a new line. @param {Record<string, unknown>} raw */
export const configText = (raw) => `${JSON.stringify(raw, null, 2)}\n`
