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

  private async fetchToken(): Promise<string> {
    const response = await this.fetchImpl(this.tokenUrl, {
      method: "POST",
      headers: {
        Authorization: this.authHeader,
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: "grant_type=client_credentials",
    });
    if (!response.ok) throw new AppFolioHttpError(response.status, await response.text());
    const body = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new AppFolioHttpError(response.status, "OAuth token response had no access_token");
    const lifetime = typeof body.expires_in === "number" ? body.expires_in : 3600;
    this.token = { value: body.access_token, until: Date.now() + Math.max(lifetime - 60, 30) * 1000 };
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
    if (this.databaseId) headers["X-AppFolio-Database-ID"] = this.databaseId;

    let attempt = 0;
    for (;;) {
      const response = await this.fetchImpl(url.toString(), {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });

      if (response.ok) {
        if (response.status === 204) return undefined;
        return response.json();
      }

      const shouldRetry = RETRYABLE_STATUSES.has(response.status) && attempt < this.maxRetries;
      if (!shouldRetry) {
        const body = await response.text();
        throw new AppFolioHttpError(response.status, body);
      }

      attempt++;
      await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * 2 ** (attempt - 1)));
    }
  }
}
