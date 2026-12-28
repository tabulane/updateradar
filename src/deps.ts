export type DepSection = "dependencies" | "devDependencies";

export interface Dependency {
  name: string;
  range: string;
  section: DepSection;
}

export function parseDependencies(packageJsonText: string): Dependency[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(packageJsonText);
  } catch (err) {
    throw new Error(
      `Could not parse package.json: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  if (parsed === null || typeof parsed !== "object") {
    throw new Error("package.json must be a JSON object.");
  }
  const obj = parsed as Record<string, unknown>;
  const out: Dependency[] = [];
  for (const section of ["dependencies", "devDependencies"] as DepSection[]) {
    const table = obj[section];
    if (table === null || typeof table !== "object" || Array.isArray(table)) continue;
    for (const [name, range] of Object.entries(table as Record<string, unknown>)) {
      if (typeof range === "string") out.push({ name, range, section });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function extractVersion(range: string): string | null {
  const trimmed = range.trim();
  if (
    trimmed === "" ||
    trimmed === "*" ||
    trimmed === "latest" ||
    /^(file:|link:|workspace:|git\+|https?:|npm:)/.test(trimmed)
  ) {
    return null;
  }
  const m = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/.exec(trimmed);
  return m ? m[1] : null;
}

interface SemVer {
  core: number[];
  prerelease: (string | number)[];
}

function parseSemVer(version: string): SemVer | null {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(version.trim());
  if (!m) return null;
  const pre = m[4]
    ? m[4].split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part))
    : [];
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], prerelease: pre };
}

export function compareVersions(a: string, b: string): number {
  const pa = parseSemVer(a);
  const pb = parseSemVer(b);
  if (!pa || !pb) return a.localeCompare(b);
  for (let i = 0; i < 3; i++) {
    if (pa.core[i] !== pb.core[i]) return pa.core[i] - pb.core[i];
  }
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;
  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const x = pa.prerelease[i];
    const y = pb.prerelease[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (typeof x === "number" && typeof y === "number") {
      if (x !== y) return x - y;
    } else if (String(x) !== String(y)) {
      return String(x).localeCompare(String(y));
    }
  }
  return 0;
}

export type DepStatus = "outdated" | "current" | "ahead" | "unknown";
export type Bump = "major" | "minor" | "patch" | "none";

export interface DepResult extends Dependency {
  current: string | null;
  latest: string | null;
  status: DepStatus;
  bump: Bump;
}

export function evaluateDependency(dep: Dependency, latest: string | null): DepResult {
  const current = extractVersion(dep.range);
  if (!current || !latest || !parseSemVer(latest)) {
    return { ...dep, current, latest, status: "unknown", bump: "none" };
  }
  const cmp = compareVersions(current, latest);
  if (cmp === 0) return { ...dep, current, latest, status: "current", bump: "none" };
  if (cmp > 0) return { ...dep, current, latest, status: "ahead", bump: "none" };
  const c = parseSemVer(current)!;
  const l = parseSemVer(latest)!;
  const bump: Bump =
    l.core[0] !== c.core[0] ? "major" : l.core[1] !== c.core[1] ? "minor" : "patch";
  return { ...dep, current, latest, status: "outdated", bump };
}

export function parseRegistryLatest(payload: unknown): string | null {
  if (payload === null || typeof payload !== "object") return null;
  const version = (payload as { version?: unknown }).version;
  return typeof version === "string" && parseSemVer(version) ? version : null;
}

export function registryUrl(packageName: string): string {
  return `https://registry.npmjs.org/${encodeURIComponent(packageName)}/latest`;
}

export function summarize(results: DepResult[]): {
  total: number;
  outdated: number;
  current: number;
  ahead: number;
  unknown: number;
} {
  const count = (s: DepStatus) => results.filter((r) => r.status === s).length;
  return {
    total: results.length,
    outdated: count("outdated"),
    current: count("current"),
    ahead: count("ahead"),
    unknown: count("unknown"),
  };
}

export function formatReport(results: DepResult[], checkedAt: Date): string {
  const s = summarize(results);
  const lines: string[] = [
    `# Dependency update report`,
    ``,
    `Checked at: ${checkedAt.toISOString()}`,
    `Total: ${s.total} · Outdated: ${s.outdated} · Current: ${s.current} · Ahead of registry: ${s.ahead} · Unknown: ${s.unknown}`,
    ``,
  ];
  const outdated = results.filter((r) => r.status === "outdated");
  if (outdated.length) {
    lines.push(`## Outdated (${outdated.length})`, ``);
    for (const r of outdated) {
      lines.push(`- ${r.name} (${r.section}): ${r.current} -> ${r.latest} [${r.bump}] (range ${r.range})`);
    }
    lines.push(``);
  }
  const unknowns = results.filter((r) => r.status === "unknown");
  if (unknowns.length) {
    lines.push(`## Unknown (${unknowns.length})`, ``);
    for (const r of unknowns) {
      lines.push(`- ${r.name} (${r.section}): range ${r.range}${r.latest ? `, latest ${r.latest}` : ""}`);
    }
    lines.push(``);
  }
  const ahead = results.filter((r) => r.status === "ahead");
  if (ahead.length) {
    lines.push(`## Ahead of registry (${ahead.length})`, ``);
    for (const r of ahead) lines.push(`- ${r.name}: ${r.current} (latest published ${r.latest})`);
    lines.push(``);
  }
  return lines.join("\n");
}
