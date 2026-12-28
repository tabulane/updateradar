import * as vscode from "vscode";
import {
  evaluateDependency,
  formatReport,
  parseDependencies,
  parseRegistryLatest,
  registryUrl,
  type DepResult,
} from "./deps";
import { LicenseManager } from "./license";

const LAST_RESULTS_KEY = "updateradar.lastResults";
const LAST_CHECKED_KEY = "updateradar.lastCheckedAt";

type FetchFn = typeof fetch;

async function fetchLatest(
  packageName: string,
  fetchFn: FetchFn = fetch
): Promise<string | null> {
  try {
    const res = await fetchFn(registryUrl(packageName), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return parseRegistryLatest(await res.json());
  } catch {
    return null;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export function activate(context: vscode.ExtensionContext): void {
  const license = new LicenseManager(
    {
      get: (key) => context.secrets.get(key),
      store: (key, value) => context.secrets.store(key, value),
      delete: (key) => context.secrets.delete(key),
    },
    () => vscode.workspace.getConfiguration("updateradar").get<string>("gumroadProductId", ""),
    fetch,
    () => vscode.workspace.getConfiguration("updateradar").get<string>("allAccessProductId", "")
  );

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "updateradar.showLicenseStatus";
  context.subscriptions.push(statusBar);

  const refreshStatusBar = async (): Promise<void> => {
    statusBar.text = (await license.isPro()) ? "$(key) UpdateRadar Pro" : "$(key) UpdateRadar Free";
    statusBar.tooltip = "UpdateRadar license status";
    statusBar.show();
  };
  void refreshStatusBar();
  void license.recheckStored().then(refreshStatusBar, refreshStatusBar);

  const promptUpgrade = async (reason: string): Promise<void> => {
    const purchase = await vscode.window.showWarningMessage(reason, "Buy Pro", "Enter License Key");
    if (purchase === "Buy Pro") {
      await vscode.commands.executeCommand("updateradar.openPurchasePage");
    } else if (purchase === "Enter License Key") {
      await vscode.commands.executeCommand("updateradar.activateLicense");
    }
  };

  const requirePro = async (feature: string): Promise<boolean> => {
    if (await license.isPro()) return true;
    await promptUpgrade(`${feature} is a Pro feature.`);
    return false;
  };

  const runCheck = async (): Promise<DepResult[] | undefined> => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      void vscode.window.showErrorMessage("Open a workspace folder first.");
      return undefined;
    }
    let pkgText: string;
    try {
      pkgText = new TextDecoder().decode(
        await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, "package.json"))
      );
    } catch {
      void vscode.window.showErrorMessage("package.json not found in the workspace root.");
      return undefined;
    }
    let deps;
    try {
      deps = parseDependencies(pkgText);
    } catch (err) {
      void vscode.window.showErrorMessage(
        err instanceof Error ? err.message : String(err)
      );
      return undefined;
    }
    if (deps.length === 0) {
      void vscode.window.showInformationMessage("No dependencies declared in package.json.");
      return [];
    }
    const results = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `UpdateRadar: checking ${deps.length} package(s) on registry.npmjs.org...`,
        cancellable: false,
      },
      async () => {
        return mapLimit(deps, 5, async (dep) => {
          const latest = await fetchLatest(dep.name);
          return evaluateDependency(dep, latest);
        });
      }
    );
    await context.globalState.update(LAST_RESULTS_KEY, results);
    await context.globalState.update(LAST_CHECKED_KEY, new Date().toISOString());
    return results;
  };

  const openPreview = async (content: string): Promise<void> => {
    const doc = await vscode.workspace.openTextDocument({ content, language: "markdown" });
    await vscode.window.showTextDocument(doc, { preview: true });
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("updateradar.checkNow", async () => {
      const results = await runCheck();
      if (!results) return;
      await openPreview(formatReport(results, new Date()));
    }),
    vscode.commands.registerCommand("updateradar.exportReport", async () => {
      if (!(await requirePro("Report export"))) return;
      let results = context.globalState.get<DepResult[]>(LAST_RESULTS_KEY);
      let checkedAt = context.globalState.get<string>(LAST_CHECKED_KEY);
      if (!results) {
        results = await runCheck();
        checkedAt = new Date().toISOString();
        if (!results) return;
      }
      const uri = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.joinPath(
          vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file("/"),
          "dependency-report.md"
        ),
        filters: { Markdown: ["md"] },
      });
      if (!uri) return;
      const content = formatReport(results, checkedAt ? new Date(checkedAt) : new Date());
      await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(content));
      void vscode.window.showInformationMessage(`Saved ${uri.fsPath}`);
    }),
    vscode.commands.registerCommand("updateradar.openPurchasePage", async () => {
      const url = vscode.workspace.getConfiguration("updateradar").get<string>("purchaseUrl", "").trim();
      if (!url) {
        void vscode.window.showWarningMessage(
          "The purchase URL is not configured yet. Set updateradar.purchaseUrl (see LAUNCH_CHECKLIST.md)."
        );
        return;
      }
      await vscode.env.openExternal(vscode.Uri.parse(url));
    }),
    vscode.commands.registerCommand("updateradar.activateLicense", async () => {
      const key = await vscode.window.showInputBox({
        title: "UpdateRadar Pro",
        prompt: "Paste the license key from your Gumroad receipt",
        password: true,
        ignoreFocusOut: true,
        validateInput: (value) => (value.trim() ? undefined : "License key is required."),
      });
      if (!key) return;
      const outcome = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "Verifying license on Gumroad...", cancellable: false },
        () => license.verify(key, true)
      );
      if (outcome.ok) {
        void vscode.window.showInformationMessage("UpdateRadar Pro is activated. Thank you!");
      } else {
        void vscode.window.showErrorMessage(`Activation failed: ${outcome.reason}`);
      }
      await refreshStatusBar();
    }),
    vscode.commands.registerCommand("updateradar.deactivateLicense", async () => {
      await license.deactivate();
      await refreshStatusBar();
      void vscode.window.showInformationMessage("License key removed from this installation.");
    }),
    vscode.commands.registerCommand("updateradar.showLicenseStatus", async () => {
      if (await license.isPro()) {
        const state = await license.getState();
        void vscode.window.showInformationMessage(
          `UpdateRadar Pro is active.${state ? ` Verified at ${state.verifiedAt}.` : ""}`
        );
      } else {
        await promptUpgrade("UpdateRadar is running in Free mode.");
      }
    })
  );
}

export function deactivate(): void {
  // Nothing to dispose manually; SecretStorage persists the license.
}
