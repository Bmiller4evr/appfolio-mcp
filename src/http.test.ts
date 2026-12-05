// ABOUTME: Tests the shared AppFolio HTTP client (auth headers, retry, error handling).
// ABOUTME: Verifies Basic auth, developer ID header, retry logic, and error throwing.
import { describe, it, expect, vi } from "vitest";
import { AppFolioHttpClient, AppFolioHttpError } from "./http";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("AppFolioHttpClient", () => {
  it("sends Basic auth and developer ID headers", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "client-id",
      password: "client-secret",
      developerId: "dev-123",
      fetchImpl,
    });

    await client.request("GET", "/tenants");

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.appfolio.com/api/v0/tenants");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${Buffer.from("client-id:client-secret").toString("base64")}`);
    expect(headers["X-AppFolio-Developer-ID"]).toBe("dev-123");
  });

  it("trades an OAuth client for a bearer token once and reuses it", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok", token_type: "Bearer", expires_in: 300 }))
      .mockImplementation(async () => jsonResponse({ ok: true }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "client-id",
      password: "client-secret",
      developerId: "dev-123",
      databaseId: "db-456",
      auth: "oauth",
      fetchImpl,
    });

    await client.request("GET", "/tenants");
    await client.request("GET", "/units");

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const [tokenUrl, tokenInit] = fetchImpl.mock.calls[0];
    expect(tokenUrl).toBe("https://api.appfolio.com/oauth/token");
    expect(tokenInit.body).toBe("grant_type=client_credentials");
    expect((tokenInit.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("client-id:client-secret").toString("base64")}`
    );
    for (const call of fetchImpl.mock.calls.slice(1)) {
      const headers = call[1].headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer tok");
      expect(headers["X-AppFolio-Developer-ID"]).toBe("dev-123");
      expect(headers["X-AppFolio-Database-ID"]).toBe("db-456");
    }
  });

  it("appends query params", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "u",
      password: "p",
      fetchImpl,
    });

    await client.request("GET", "/tenants", { query: { page: "2" } });

    const [url] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.appfolio.com/api/v0/tenants?page=2");
  });

  it("retries on 429 then succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "u",
      password: "p",
      fetchImpl,
      retryDelayMs: 1,
    });

    const result = await client.request("GET", "/tenants");

    expect(result).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("throws AppFolioHttpError after exhausting retries", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("server error", { status: 500 }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "u",
      password: "p",
      fetchImpl,
      retryDelayMs: 1,
      maxRetries: 2,
    });

    await expect(client.request("GET", "/tenants")).rejects.toThrow(AppFolioHttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(3); // 1 initial + 2 retries
  });

  it("does not retry on 4xx other than 429", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("not found", { status: 404 }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "u",
      password: "p",
      fetchImpl,
    });

    await expect(client.request("GET", "/tenants/999")).rejects.toThrow(AppFolioHttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("returns undefined for 204 No Content response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "u",
      password: "p",
      fetchImpl,
    });

    const result = await client.request("DELETE", "/tenants/123");

    expect(result).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  describe("OAuth", () => {
    const tokenResponse = (token: string, expires_in: unknown = 300) =>
      jsonResponse({ access_token: token, token_type: "Bearer", expires_in });
    const isToken = (url: unknown) => String(url).endsWith("/oauth/token");
    const oauthClient = (fetchImpl: typeof fetch) =>
      new AppFolioHttpClient({
        baseUrl: "https://api.appfolio.com/api/v0",
        username: "id",
        password: "secret",
        databaseId: "db",
        auth: "oauth",
        fetchImpl,
        retryDelayMs: 0,
      });

    it("refreshes the token once it nears expiry", async () => {
      vi.useFakeTimers();
      try {
        let n = 0;
        const fetchImpl = vi.fn(async (url: unknown, _init?: RequestInit) => (isToken(url) ? tokenResponse(`t${++n}`) : jsonResponse({})));
        const client = oauthClient(fetchImpl as unknown as typeof fetch);
        await client.request("GET", "/units");
        vi.advanceTimersByTime(241_000);
        await client.request("GET", "/units");
        const auths = fetchImpl.mock.calls.filter((c) => !isToken(c[0])).map((c) => (c[1] as RequestInit).headers as Record<string, string>);
        expect(auths.map((h) => h.Authorization)).toEqual(["Bearer t1", "Bearer t2"]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("shares one token request between concurrent first calls", async () => {
      const fetchImpl = vi.fn(async (url: unknown, _init?: RequestInit) => (isToken(url) ? tokenResponse("t") : jsonResponse({})));
      const client = oauthClient(fetchImpl as unknown as typeof fetch);
      await Promise.all([client.request("GET", "/a"), client.request("GET", "/b"), client.request("GET", "/c")]);
      expect(fetchImpl.mock.calls.filter((c) => isToken(c[0]))).toHaveLength(1);
    });

    it("tries again after a refused token request, with a token-specific error", async () => {
      const fetchImpl = vi
        .fn()
        .mockImplementationOnce(async () => new Response('{"error":"invalid_client"}', { status: 401 }))
        .mockImplementation(async (url: unknown) => (isToken(url) ? tokenResponse("t") : jsonResponse({ ok: 1 })));
      const client = oauthClient(fetchImpl as unknown as typeof fetch);
      await expect(client.request("GET", "/units")).rejects.toThrow(/OAuth token request failed/);
      await expect(client.request("GET", "/units")).resolves.toEqual({ ok: 1 });
    });

    it("retries a 503 from the token endpoint", async () => {
      const fetchImpl = vi
        .fn()
        .mockImplementationOnce(async () => new Response("busy", { status: 503 }))
        .mockImplementation(async (url: unknown) => (isToken(url) ? tokenResponse("t") : jsonResponse({ ok: 1 })));
      await expect(oauthClient(fetchImpl as unknown as typeof fetch).request("GET", "/units")).resolves.toEqual({ ok: 1 });
    });

    it("rejects a token response without access_token", async () => {
      const fetchImpl = vi.fn(async () => jsonResponse({ expires_in: 300 }));
      await expect(oauthClient(fetchImpl as unknown as typeof fetch).request("GET", "/units")).rejects.toThrow(/no access_token/);
    });

    it("on a 401 with a cached token, fetches a new token and retries once", async () => {
      let n = 0;
      let apiCalls = 0;
      const fetchImpl = vi.fn(async (url: unknown, _init?: RequestInit) => {
        if (isToken(url)) return tokenResponse(`t${++n}`);
        apiCalls++;
        return apiCalls === 2 ? new Response("HTTP Token: Access denied.", { status: 401 }) : jsonResponse({ ok: apiCalls });
      });
      const client = oauthClient(fetchImpl as unknown as typeof fetch);
      await client.request("GET", "/units"); // caches t1
      await expect(client.request("GET", "/units")).resolves.toEqual({ ok: 3 });
      const last = fetchImpl.mock.calls.at(-1)![1] as RequestInit;
      expect((last.headers as Record<string, string>).Authorization).toBe("Bearer t2");
    });

    it("does not retry a 401 on a token fetched for this very request", async () => {
      const fetchImpl = vi.fn(async (url: unknown, _init?: RequestInit) => (isToken(url) ? tokenResponse("t") : new Response("denied", { status: 401 })));
      await expect(oauthClient(fetchImpl as unknown as typeof fetch).request("GET", "/units")).rejects.toThrow(/401/);
      expect(fetchImpl.mock.calls.filter((c) => isToken(c[0]))).toHaveLength(1);
      expect(fetchImpl.mock.calls.filter((c) => !isToken(c[0]))).toHaveLength(1);
    });

    it("gives up after one 401 retry", async () => {
      let apiCalls = 0;
      const fetchImpl = vi.fn(async (url: unknown, _init?: RequestInit) => {
        if (isToken(url)) return tokenResponse("t");
        apiCalls++;
        return apiCalls === 1 ? jsonResponse({}) : new Response("denied", { status: 401 });
      });
      const client = oauthClient(fetchImpl as unknown as typeof fetch);
      await client.request("GET", "/units");
      await expect(client.request("GET", "/units")).rejects.toThrow(/401/);
      expect(apiCalls).toBe(3);
    });

    it("rejects a token response that is not JSON", async () => {
      const fetchImpl = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response("<html>oops</html>", { status: 200 }));
      await expect(oauthClient(fetchImpl as unknown as typeof fetch).request("GET", "/units")).rejects.toThrow(/not JSON/);
    });

    it("reports a network failure on the token request as a token error", async () => {
      const fetchImpl = vi.fn(async (_url: unknown, _init?: RequestInit) => {
        throw new TypeError("fetch failed");
      });
      await expect(oauthClient(fetchImpl as unknown as typeof fetch).request("GET", "/units")).rejects.toThrow(/OAuth token request failed: TypeError/);
    });

    it("puts a timeout on the token request only, never on API calls", async () => {
      const fetchImpl = vi.fn(async (url: unknown, _init?: RequestInit) => (isToken(url) ? tokenResponse("t") : jsonResponse({})));
      await oauthClient(fetchImpl as unknown as typeof fetch).request("POST", "/reports/x", { body: {} });
      const [tokenCall, apiCall] = fetchImpl.mock.calls;
      expect((tokenCall![1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
      expect((apiCall![1] as RequestInit).signal).toBeUndefined();
    });

    it("falls back to a 300 second lifetime when expires_in is unusable", async () => {
      vi.useFakeTimers();
      try {
        let n = 0;
        const fetchImpl = vi.fn(async (url: unknown, _init?: RequestInit) => (isToken(url) ? tokenResponse(`t${++n}`, "soon") : jsonResponse({})));
        const client = oauthClient(fetchImpl as unknown as typeof fetch);
        await client.request("GET", "/units");
        vi.advanceTimersByTime(241_000);
        await client.request("GET", "/units");
        expect(fetchImpl.mock.calls.filter((c) => isToken(c[0]))).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it("refuses oauth without a database id", () => {
      expect(() => new AppFolioHttpClient({ baseUrl: "https://x", username: "u", password: "p", auth: "oauth" })).toThrow(/databaseId/);
    });

    it("sends neither a bearer token nor a database id in basic mode", async () => {
      const fetchImpl = vi.fn(async () => jsonResponse({}));
      const client = new AppFolioHttpClient({ baseUrl: "https://x", username: "u", password: "p", databaseId: "db", fetchImpl: fetchImpl as unknown as typeof fetch });
      await client.request("GET", "/units");
      const headers = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
      expect(headers.Authorization.startsWith("Basic ")).toBe(true);
      expect(headers["X-AppFolio-Database-ID"]).toBeUndefined();
    });
  });

  it("strips sensitive fields from every response before returning it", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ TaxpayerId: "x", vendor_tax_id: "y", Name: "z" }));
    const client = new AppFolioHttpClient({
      baseUrl: "https://api.appfolio.com/api/v0",
      username: "client-id",
      password: "client-secret",
      developerId: "dev-123",
      fetchImpl,
    });

    await expect(client.request("GET", "/vendors")).resolves.toEqual({ Name: "z" });
  });
});
