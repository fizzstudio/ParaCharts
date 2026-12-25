// WHICH BUILD THIS IS: fills in the version, commit, and date that testers
// quote in bug reports.

export interface BuildInfo {
  version: string;
  /** The full commit hash */
  commit: string;
  /** When the commit was made (ISO 8601) */
  date: string;
}

/** Replace {{version}}, {{commit}}, {{shortCommit}}, {{date}}, and {{dateText}} in a page */
export function fillBuildInfo(html: string, { version, commit, date }: BuildInfo): string {
  const values: Record<string, string> = {
    version,
    commit,
    shortCommit: commit.slice(0, 8),
    date,
    // In UTC, and saying so: the build runs on GitHub, and the team is in
    // several time zones
    dateText: new Intl.DateTimeFormat('en-US', {
      dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC',
    }).format(new Date(date)) + ' UTC',
  };
  return html.replace(/\{\{(\w+)\}\}/g, (match, name) => values[name] ?? match);
}
