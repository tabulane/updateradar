/**
 * Gumroad license verification.
 *
 * Uses POST https://api.gumroad.com/v2/licenses/verify with form-encoded
 * `product_id` and `license_key`. A successful HTTP response is NOT enough:
 * refunded / chargebacked / cancelled purchases still return success:true,
 * so those flags are checked explicitly.
 *
 * Two product IDs are accepted: this extension's own Gumroad product and
 * the optional Tabulane All-Access subscription product. A key issued for
 * either product activates Pro.
 *
 * The license key itself is stored by the caller in VS Code SecretStorage.
 * This module never logs the key.
 */

export interface SecretStore {
  // PromiseLike (not Promise) because vscode.SecretStorage returns Thenable.
  get(key: string): PromiseLike<string | undefined>;
  store(key: string, value: string): PromiseLike<void>;
  delete(key: string): PromiseLike<void>;
}

export interface LicenseState {
  productId: string;
  verifiedAt: string;
  uses?: number;
}

export type VerifyOutcome =
  | { ok: true; uses?: number }
  | { ok: false; reason: string };

interface GumroadPurchase {
  refunded?: boolean;
  chargebacked?: boolean;
  subscription_cancelled_at?: string | null;
  subscription_ended_at?: string | null;
  subscription_failed_at?: string | null;
}

interface GumroadVerifyResponse {
  success?: boolean;
  message?: string;
  uses?: number;
  purchase?: GumroadPurchase;
}

export const LICENSE_KEY_SECRET = "updateradar.licenseKey";
export const LICENSE_STATE_SECRET = "updateradar.licenseState";

type FetchFn = typeof fetch;

export class LicenseManager {
  constructor(
    private readonly secrets: SecretStore,
    private readonly getProductId: () => string,
    private readonly fetchFn: FetchFn = fetch,
    private readonly getAltProductId: () => string = () => ""
  ) {}

  private productIds(): string[] {
    const ids = [this.getProductId().trim(), this.getAltProductId().trim()].filter(Boolean);
    return [...new Set(ids)];
  }

  async getStoredKey(): Promise<string | undefined> {
    return this.secrets.get(LICENSE_KEY_SECRET);
  }

  async getState(): Promise<LicenseState | undefined> {
    const raw = await this.secrets.get(LICENSE_STATE_SECRET);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as LicenseState;
    } catch {
      return undefined;
    }
  }

  /** True only when a previously verified state matches an accepted product. */
  async isPro(): Promise<boolean> {
    const ids = this.productIds();
    if (ids.length === 0) return false;
    const state = await this.getState();
    return !!state && ids.includes(state.productId);
  }

  /**
   * Verify a key against Gumroad (own product first, then All-Access) and,
   * on success, cache the entitlement. `incrementUses` should be true only
   * for an explicit activation, so routine startup re-checks do not inflate
   * Gumroad's use counter.
   */
  async verify(licenseKey: string, incrementUses: boolean): Promise<VerifyOutcome> {
    const ids = this.productIds();
    if (ids.length === 0) {
      return { ok: false, reason: "Gumroad product_id is not configured yet." };
    }
    const key = licenseKey.trim();
    if (!key) {
      return { ok: false, reason: "License key is empty." };
    }
    let lastReason = "This license key is not valid for this product.";
    for (const productId of ids) {
      const outcome = await this.verifyWith(productId, key, incrementUses);
      if (outcome.ok) return outcome;
      lastReason = outcome.reason;
    }
    return { ok: false, reason: lastReason };
  }

  private async verifyWith(
    productId: string,
    key: string,
    incrementUses: boolean
  ): Promise<VerifyOutcome> {
    let response: Response;
    try {
      const body = new URLSearchParams();
      body.append("product_id", productId);
      body.append("license_key", key);
      body.append("increment_uses_count", incrementUses ? "true" : "false");
      response = await this.fetchFn("https://api.gumroad.com/v2/licenses/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return { ok: false, reason: "Could not reach Gumroad. Check your connection and try again." };
    }

    const data = (await response.json().catch(() => ({}))) as GumroadVerifyResponse;

    if (!response.ok || data.success !== true) {
      return { ok: false, reason: data.message?.trim() ? data.message : "This license key is not valid for this product." };
    }

    const purchase = data.purchase ?? {};
    if (purchase.refunded || purchase.chargebacked) {
      return { ok: false, reason: "This purchase was refunded or charged back, so the license is no longer active." };
    }
    if (
      purchase.subscription_cancelled_at ||
      purchase.subscription_ended_at ||
      purchase.subscription_failed_at
    ) {
      return { ok: false, reason: "This subscription is no longer active." };
    }

    await this.secrets.store(LICENSE_KEY_SECRET, key);
    const state: LicenseState = {
      productId,
      verifiedAt: new Date().toISOString(),
      uses: data.uses,
    };
    await this.secrets.store(LICENSE_STATE_SECRET, JSON.stringify(state));
    return { ok: true, uses: data.uses };
  }

  /** Re-verify the stored key without incrementing Gumroad's use counter. */
  async recheckStored(): Promise<boolean> {
    const key = await this.getStoredKey();
    if (!key) return false;
    const outcome = await this.verify(key, false);
    return outcome.ok;
  }

  async deactivate(): Promise<void> {
    await this.secrets.delete(LICENSE_KEY_SECRET);
    await this.secrets.delete(LICENSE_STATE_SECRET);
  }
}
