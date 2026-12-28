import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  compareVersions,
  evaluateDependency,
  extractVersion,
  formatReport,
  parseDependencies,
  parseRegistryLatest,
  registryUrl,
} from "../deps";

test("parses dependencies and devDependencies", () => {
  const deps = parseDependencies(
    JSON.stringify({
      dependencies: { react: "^18.2.0" },
      devDependencies: { typescript: "~5.4.0", vite: "*" },
    })
  );
  assert.deepEqual(
    deps.map((d) => d.name),
    ["react", "typescript", "vite"]
  );
  assert.equal(deps[0].section, "dependencies");
  assert.throws(() => parseDependencies("{broken"));
});

test("extracts versions from ranges and rejects unpinned ones", () => {
  assert.equal(extractVersion("^1.2.3"), "1.2.3");
  assert.equal(extractVersion(">=2.0.0 <3.0.0"), "2.0.0");
  assert.equal(extractVersion("~5.4.0-beta.1"), "5.4.0-beta.1");
  assert.equal(extractVersion("*"), null);
  assert.equal(extractVersion("latest"), null);
  assert.equal(extractVersion("file:../local"), null);
  assert.equal(extractVersion("workspace:*"), null);
});

test("compares semver including prereleases", () => {
  assert.ok(compareVersions("1.2.3", "1.2.4") < 0);
  assert.ok(compareVersions("2.0.0", "1.9.9") > 0);
  assert.ok(compareVersions("1.0.0-alpha", "1.0.0") < 0);
  assert.ok(compareVersions("1.0.0-alpha.1", "1.0.0-alpha.2") < 0);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
});

test("evaluates outdated with bump levels", () => {
  const dep = { name: "x", range: "^1.2.3", section: "dependencies" as const };
  assert.equal(evaluateDependency(dep, "2.0.0").bump, "major");
  assert.equal(evaluateDependency(dep, "1.3.0").bump, "minor");
  assert.equal(evaluateDependency(dep, "1.2.9").bump, "patch");
  assert.equal(evaluateDependency(dep, "1.2.3").status, "current");
  assert.equal(evaluateDependency(dep, "1.2.2").status, "ahead");
  assert.equal(evaluateDependency(dep, null).status, "unknown");
});

test("parses registry responses and builds URLs", () => {
  assert.equal(parseRegistryLatest({ version: "3.1.4" }), "3.1.4");
  assert.equal(parseRegistryLatest({ version: "not-a-version" }), null);
  assert.equal(parseRegistryLatest(null), null);
  assert.match(registryUrl("@scope/pkg"), /%40scope%2Fpkg\/latest/);
});

test("formats a report with outdated entries", () => {
  const results = [
    evaluateDependency({ name: "a", range: "^1.0.0", section: "dependencies" }, "2.0.0"),
    evaluateDependency({ name: "b", range: "^1.0.0", section: "devDependencies" }, "1.0.0"),
  ];
  const report = formatReport(results, new Date("2026-12-27T00:00:00Z"));
  assert.match(report, /Outdated: 1/);
  assert.match(report, /a \(dependencies\): 1\.0\.0 -> 2\.0\.0 \[major\]/);
});
