// Tiny Firebase Realtime Database client for the laptop (REST, no SDK).
// Signs in as the laptop's Firebase user (email/password) and refreshes the token when it expires.
export class FirebaseDb {
  constructor({ dbUrl, apiKey, email, password }) {
    Object.assign(this, { dbUrl: dbUrl.replace(/\/$/, ''), apiKey, email, password });
    this.token = null;
    this.tokenExpires = 0;
    this.refreshToken = null;
  }

  static fromEnv(env) {
    const { FIREBASE_DB_URL: dbUrl, FIREBASE_API_KEY: apiKey, FIREBASE_EMAIL: email, FIREBASE_PASSWORD: password } = env;
    if (!dbUrl || !apiKey || !email || !password) return null;
    return new FirebaseDb({ dbUrl, apiKey, email, password });
  }

  async #auth() {
    if (this.token && Date.now() < this.tokenExpires - 60_000) return this.token;
    const refresh = this.refreshToken;
    const res = refresh
      ? await fetch(`https://securetoken.googleapis.com/v1/token?key=${this.apiKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }),
      })
      : await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${this.apiKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: this.email, password: this.password, returnSecureToken: true }),
      });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      this.refreshToken = null;
      throw new Error(`Firebase sign-in failed (HTTP ${res.status}): ${body.error?.message ?? res.statusText}`);
    }
    this.token = body.idToken ?? body.id_token;
    this.refreshToken = body.refreshToken ?? body.refresh_token;
    this.tokenExpires = Date.now() + Number(body.expiresIn ?? body.expires_in ?? 3600) * 1000;
    return this.token;
  }

  async #req(method, path, value) {
    const token = await this.#auth();
    const res = await fetch(`${this.dbUrl}/${path}.json?auth=${encodeURIComponent(token)}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: value === undefined ? undefined : JSON.stringify(value),
    });
    if (!res.ok) throw new Error(`Firebase ${method} /${path} failed (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  get(path) { return this.#req('GET', path); }
  put(path, value) { return this.#req('PUT', path, value); }
  patch(path, value) { return this.#req('PATCH', path, value); }
  remove(path) { return this.#req('DELETE', path); }
}
