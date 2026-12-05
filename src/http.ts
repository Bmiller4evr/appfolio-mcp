// ABOUTME: Shared HTTP client for both AppFolio APIs (Basic or OAuth auth, retry/backoff, pagination).
// ABOUTME: Every AppFolio network call in this codebase goes through here, nowhere else.
export interface AppFolioHttpClientOptions {
  baseUrl: string;
  username: string;
  password: string;
  developerId?: string;
  /**
   * "oauth" trades username/password (an OAuth client id/secret from AppFolio Developer Space) for a
   * client-credentials bearer token. AppFolio ends Database API Basic Auth on 2027-03-01.
   */
  auth?: "basic" | "oauth";
  tokenUrl?: string;
  /** OAuth calls must name the database: the UUID Developer Space shows on the credential's page. */
  databaseId?: string;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  retryDelayMs?: number;
}

export class AppFolioHttpError extends Error {
  constructor(public status: number, public body: string) {
    super(`AppFolio request failed with ${status}: ${body}`);
    this.name = "AppFolioHttpError";
  }
}

export class AppFolioTokenError extends AppFolioHttpError {
  constructor(status: number, body: string) {
    super(status, `OAuth token request failed: ${body}`);
    this.name = "AppFolioTokenError";
  }
}

/** AppFolio's verified token lifetime; used when a response omits or garbles expires_in. */
const DEFAULT_TOKEN_SECONDS = 300;
const REQUEST_TIMEOUT_MS = 30_000;

export const APPFOLIO_TOKEN_URL = "https://api.appfolio.com/oauth/token";

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

export class AppFolioHttpClient {
  private baseUrl: string;
  private authHeader: string;
  private auth: "basic" | "oauth";
  private tokenUrl: string;
  private token: { value: string; until: number } | null = null;
  private pendingToken: Promise<string> | null = null;
  private developerId?: string;
  private databaseId?: string;
  private fetchImpl: typeof fetch;
  private maxRetries: number;
  private retryDelayMs: number;

  constructor(opts: AppFolioHttpClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.authHeader = `Basic ${Buffer.from(`${opts.username}:${opts.password}`).toString("base64")}`;
    this.auth = opts.auth ?? "basic";
    this.tokenUrl = opts.tokenUrl ?? APPFOLIO_TOKEN_URL;
    this.developerId = opts.developerId;
    this.databaseId = opts.databaseId;
    if (this.auth === "oauth" && !this.databaseId) {
      throw new Error("AppFolio OAuth needs a databaseId (X-AppFolio-Database-ID)");
    }
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.maxRetries = opts.maxRetries ?? 3;
    this.retryDelayMs = opts.retryDelayMs ?? 250;
  }

  private async authorization(): Promise<string> {
    if (this.auth === "basic") return this.authHeader;
    if (this.token && Date.now() < this.token.until) return `Bearer ${this.token.value}`;
    this.pendingToken ??= this.fetchToken().finally(() => {
      this.pendingToken = null;
    });
    return `Bearer ${await this.pendingToken}`;
  }

  /** Runs one HTTP call, retrying 429 and 5xx with exponential backoff. */
  private async fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const response = await this.fetchImpl(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt >= this.maxRetries) return response;
      await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * 2 ** attempt));
    }
  }

  private async fetchToken(): Promise<string> {
    const response = await this.fetchWithRetry(this.tokenUrl, {
      method: "POST",
      headers: {
        Authorization: this.authHeader,
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: "grant_type=client_credentials",
    });
    const text = await response.text();
    if (!response.ok) throw new AppFolioTokenError(response.status, text);
    let body: { access_token?: unknown; expires_in?: unknown };
    try {
      body = JSON.parse(text);
    } catch {
      throw new AppFolioTokenError(response.status, `response was not JSON: ${text.slice(0, 200)}`);
    }
    if (typeof body.access_token !== "string" || !body.access_token) {
      throw new AppFolioTokenError(response.status, "response had no access_token");
    }
    const parsed = Number(body.expires_in);
    const lifetime = Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TOKEN_SECONDS;
    // Refresh a minute early, or halfway through a very short lifetime.
    const margin = Math.min(60, lifetime / 2);
    this.token = { value: body.access_token, until: Date.now() + (lifetime - margin) * 1000 };
    return body.access_token;
  }

  async request(
    method: string,
    path: string,
    opts: { query?: Record<string, string>; body?: unknown } = {}
  ): Promise<unknown> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(opts.query ?? {})) {
      url.searchParams.set(key, value);
    }

    const headers: Record<string, string> = {
      Authorization: await this.authorization(),
      "content-type": "application/json",
    };
    if (this.developerId) headers["X-AppFolio-Developer-ID"] = this.developerId;
    if (this.auth === "oauth" && this.databaseId) headers["X-AppFolio-Database-ID"] = this.databaseId;

    const send = () =>
      this.fetchWithRetry(url.toString(), {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });

    let response = await send();
    // A 401 with a cached token means AppFolio no longer honours it (revoked, rotated, clock skew):
    // fetch a fresh token and try once more. Safe for writes, since a 401 was never processed.
    if (response.status === 401 && this.auth === "oauth") {
      this.token = null;
      headers.Authorization = await this.authorization();
      response = await send();
    }

    if (response.ok) {
      if (response.status === 204) return undefined;
      return response.json();
    }
    throw new AppFolioHttpError(response.status, await response.text());
  }
}
