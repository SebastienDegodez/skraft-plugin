/**
 * CiWorkflows — the GitHub Actions workflow files the plugin ships for a project's CI, read as
 * the plugin holds them.
 *
 * @typedef {{ read: (name: string) => Promise<string | null> }} CiWorkflows
 *   read: the file of that name under the plugin's `ci/` folder, null when the plugin ships none.
 */
export {}
