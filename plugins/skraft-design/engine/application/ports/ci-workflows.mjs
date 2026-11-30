/**
 * CiWorkflows — the CI workflow files the plugin ships, under its `ci/` folder.
 *
 * @typedef {{ read: (name: string) => Promise<string | null> }} CiWorkflows
 *   name is a file name (`skraft-design.yml`); null when the plugin has none.
 */
export {}
