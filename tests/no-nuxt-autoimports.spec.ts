import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import LoginCodeInput from "@devopsplaybook.io/common-web/components/LoginCodeInput.vue";
import LoginWithCodeCard from "@devopsplaybook.io/common-web/components/LoginWithCodeCard.vue";
import AuthorizeDeviceCard from "@devopsplaybook.io/common-web/components/AuthorizeDeviceCard.vue";
import type { LoginCodeService } from "@devopsplaybook.io/common-web/services/LoginCodeService";

const SOURCE_ROOT = process.env.COMMON_WEB_PACKED_DIR ?? process.cwd();

const SHIPPED_DIRECTORIES = ["components", "composables", "services", "stores"];

function discoverShippedFiles(root: string): string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
      const relativePath = posix.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(relativePath);
      } else if (entry.isFile() && /\.(?:ts|vue)$/.test(entry.name)) {
        files.push(relativePath);
      }
    }
  };
  for (const directory of SHIPPED_DIRECTORIES) {
    walk(directory);
  }
  return files.sort();
}

const SHIPPED_FILES = discoverShippedFiles(SOURCE_ROOT);

function discoverShippedCssAssets(root: string): string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
      const relativePath = posix.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(relativePath);
      } else if (entry.isFile() && entry.name.endsWith(".css")) {
        files.push(relativePath);
      }
    }
  };
  walk("assets");
  return files.sort();
}

const SHIPPED_CSS_ASSETS = discoverShippedCssAssets(SOURCE_ROOT);

const LOGIN_CODE_COMPONENTS = [
  "components/LoginCodeInput.vue",
  "components/LoginWithCodeCard.vue",
  "components/AuthorizeDeviceCard.vue",
];

function styleBlocksOf(source: string): string[] {
  return [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(
    (match) => match[1]!,
  );
}

function styleImportSpecifiers(css: string): string[] {
  const specifiers: string[] = [];
  for (const match of css.matchAll(
    /@import\s+(?:url\(\s*)?["']?([^"'()\s;]+)["']?\s*\)?/g,
  )) {
    specifiers.push(match[1]!);
  }
  return specifiers;
}

// Identifiers only available through a Nuxt application context.
const FORBIDDEN = [
  "#imports",
  "useRuntimeConfig",
  "useState",
  "useNuxtApp",
  "defineNuxtPlugin",
  "navigateTo",
  "useHead",
  "useAsyncData",
  "useFetch",
  "useRoute",
  "useRouter",
  'from "nuxt"',
  'from "#app"',
];

const ALLOWED_THIRD_PARTY_IMPORTS = new Set([
  "vue",
  "axios",
  "jwt-decode",
  "mitt",
  "pinia",
]);

function sourceOf(file: string): string {
  return readFileSync(join(SOURCE_ROOT, file), "utf8");
}

function importedSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const patterns = [
    /import\s+(?:type\s+)?[\s\S]*?\sfrom\s+["']([^"']+)["']/g,
    /export\s+(?:type\s+)?[\s\S]*?\sfrom\s+["']([^"']+)["']/g,
    /import\s+["']([^"']+)["']/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      specifiers.push(match[1]!);
    }
  }
  return specifiers;
}

function resolvesToShippedFile(specifier: string, importer: string): boolean {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
    return false;
  }
  const base = posix.normalize(posix.join(posix.dirname(importer), specifier));
  return [`${base}`, `${base}.ts`, `${base}.vue`, `${base}/index.ts`].some(
    (candidate) => SHIPPED_FILES.includes(candidate),
  );
}

const wrappers: VueWrapper[] = [];

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("shipped sources do not depend on Nuxt", () => {
  it("discovers every shipped source file", () => {
    expect(SHIPPED_FILES.length).toBeGreaterThanOrEqual(28);
    for (const directory of SHIPPED_DIRECTORIES) {
      expect(
        SHIPPED_FILES.some((file) => file.startsWith(`${directory}/`)),
        `expected shipped files under ${directory}/`,
      ).toBe(true);
    }
  });

  it("contains no Nuxt-only identifiers", () => {
    for (const file of SHIPPED_FILES) {
      const source = sourceOf(file);
      for (const forbidden of FORBIDDEN) {
        expect(source, `${file} must not reference ${forbidden}`).not.toContain(
          forbidden,
        );
      }
    }
  });

  it("only imports from the documented plain-Vue modules", () => {
    for (const file of SHIPPED_FILES) {
      const source = sourceOf(file);
      expect(source, `${file} must not use dynamic import() or require()`).not.toMatch(
        /\b(?:import|require)\s*\(/,
      );
      const scriptSource = source.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
      for (const specifier of importedSpecifiers(scriptSource)) {
        const allowed =
          ALLOWED_THIRD_PARTY_IMPORTS.has(specifier) ||
          resolvesToShippedFile(specifier, file);
        expect(
          allowed,
          `${file} imports ${specifier}`,
        ).toBe(true);
      }
    }
  });

  it("only uses relative shipped CSS assets in style @import rules", () => {
    for (const file of SHIPPED_FILES) {
      if (!file.endsWith(".vue")) continue;
      for (const css of styleBlocksOf(sourceOf(file))) {
        for (const specifier of styleImportSpecifiers(css)) {
          expect(
            specifier.startsWith("./") || specifier.startsWith("../"),
            `${file} must use a relative CSS @import, got "${specifier}"`,
          ).toBe(true);
          const resolved = posix.normalize(
            posix.join(posix.dirname(file), specifier),
          );
          expect(
            SHIPPED_CSS_ASSETS.includes(resolved),
            `${file} CSS @import "${specifier}" must resolve to a shipped stylesheet under assets/`,
          ).toBe(true);
        }
      }
    }
  });

  it("imports the shared login-code stylesheet from the login-code components", () => {
    for (const file of LOGIN_CODE_COMPONENTS) {
      const specifiers = styleBlocksOf(sourceOf(file)).flatMap(
        styleImportSpecifiers,
      );
      expect(
        specifiers,
        `${file} must import the shared login-code stylesheet`,
      ).toContain("../assets/css/login-code.css");
    }
  });

  it("mounts the components in a plain Vitest environment without warnings", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const service = {
      capabilities: vi.fn().mockResolvedValue({
        enabled: false,
        available: false,
        codeLength: 8,
        rotationSeconds: 30,
        graceSeconds: 60,
        ttlSeconds: 300,
        pollIntervalMs: 2000,
        approveRequiresPassword: false,
        serverTime: "2026-11-25T12:00:00.000Z",
      }),
      create: vi.fn(),
      poll: vi.fn(),
      cancel: vi.fn(),
      preview: vi.fn(),
      approve: vi.fn(),
    } as unknown as LoginCodeService;

    wrappers.push(
      mount(LoginCodeInput, { props: { modelValue: "BCDFGHJK" } }),
      mount(LoginWithCodeCard, { props: { service, autoStart: false } }),
      mount(AuthorizeDeviceCard, { props: { service } }),
    );
    await flushPromises();

    expect(wrappers[0]!.text()).toContain("Login code");
    expect(wrappers[1]!.text()).toContain("Sign in with a code");
    expect(wrappers[2]!.text()).toContain("Approve a sign-in");

    const warnings = warn.mock.calls
      .map((call) => String(call[0]))
      .filter((message) => message.includes("Failed to resolve component"));
    expect(warnings).toEqual([]);
  });
});
