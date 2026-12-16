export interface AppConfig {
  SERVER_URL: string;
}

const DEFAULT_CONFIG: Readonly<AppConfig> = Object.freeze({ SERVER_URL: "/api" });
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

let insecureUrlWarned = false;

function normalizeServerUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function warnAboutInsecureUrl(serverUrl: string): void {
  const inDevelopment =
    typeof process !== "undefined" && process.env.NODE_ENV !== "production";

  try {
    const url = new URL(serverUrl);
    if (url.protocol !== "http:" || LOOPBACK_HOSTS.has(url.hostname)) return;
    if (inDevelopment) {
      console.warn(`[common-web] SERVER_URL uses insecure HTTP: ${url.origin}`);
    } else if (!insecureUrlWarned) {
      insecureUrlWarned = true;
      console.warn(
        `[common-web] SERVER_URL uses insecure HTTP in production: ${url.origin}; the bearer token will be sent in cleartext`,
      );
    }
  } catch {
    // Relative URLs inherit the page scheme and are not checked.
  }
}

export default class Config {
  private static current: Readonly<AppConfig> = DEFAULT_CONFIG;

  static snapshot(): Readonly<AppConfig> {
    return Config.current;
  }

  static async get(): Promise<AppConfig> {
    return { ...Config.snapshot() };
  }

  static set(config: Partial<AppConfig>): void {
    const next: Partial<AppConfig> = { ...config };
    if (typeof config.SERVER_URL === "string") {
      next.SERVER_URL = normalizeServerUrl(config.SERVER_URL);
      warnAboutInsecureUrl(next.SERVER_URL);
    }
    Config.current = Object.freeze({ ...Config.current, ...next });
  }

  static reset(): void {
    Config.current = DEFAULT_CONFIG;
    insecureUrlWarned = false;
  }
}
