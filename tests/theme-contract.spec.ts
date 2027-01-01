import { readFileSync } from "node:fs";
import { posix, resolve } from "node:path";
import postcss, {
  type AtRule,
  type Declaration,
  type Root,
  type Rule,
} from "postcss";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = process.env.COMMON_WEB_PACKED_DIR ?? process.cwd();

const COMPONENTS = [
  "components/LoginWithCodeCard.vue",
  "components/AuthorizeDeviceCard.vue",
  "components/LoginCodeInput.vue",
] as const;

const CARD_CLASSES: Record<string, string> = {
  "components/LoginWithCodeCard.vue": "login-with-code-card",
  "components/AuthorizeDeviceCard.vue": "authorize-device-card",
};

const CARD_CHROME = [
  "background",
  "border",
  "border-radius",
  "box-shadow",
  "padding",
];

// Host tokens the components are allowed to consume (documented contract).
const HOST_TOKENS = new Set([
  "color-surface",
  "color-surface-raised",
  "color-text",
  "color-text-muted",
  "color-border",
  "color-primary",
  "color-primary-hover",
  "color-on-primary",
  "color-warning",
  "color-error",
  "color-danger",
  "color-success",
  "color-text-inverse",
  "color-on-success",
  "color-on-error",
  "color-on-warning",
]);

// `--color-danger` is documented as the optional alias for `--color-error`.
const OPTIONAL_HOST_TOKENS = new Set(["color-danger"]);

const COLOUR_PROPERTIES = new Set([
  "color",
  "background",
  "background-color",
  "border",
  "border-color",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "outline",
  "outline-color",
]);

const ALLOWED_KEYWORDS =
  /\b(?:transparent|inherit|initial|unset|revert|revert-layer|currentcolor|none)\b/gi;

const NAMED_COLOURS = [
  "black",
  "white",
  "red",
  "green",
  "blue",
  "gray",
  "grey",
  "yellow",
  "orange",
  "purple",
  "pink",
  "brown",
  "silver",
  "gold",
  "navy",
  "teal",
  "olive",
  "maroon",
  "lime",
  "aqua",
  "fuchsia",
  "cyan",
  "magenta",
  "beige",
  "ivory",
  "khaki",
  "coral",
  "salmon",
  "crimson",
  "indigo",
  "violet",
  "wheat",
  "tan",
  "azure",
  "lavender",
];

function sourceOf(file: string): string {
  return readFileSync(resolve(SOURCE_ROOT, file), "utf8");
}

const SHARED_LOGIN_CODE_STYLESHEET = "assets/css/login-code.css";

function styleBlockOf(file: string): string {
  const match = sourceOf(file).match(/<style[^>]*>([\s\S]*?)<\/style>/);
  if (!match) throw new Error(`${file} has no <style> block`);
  return match[1]!;
}

function cssSourceOf(file: string): string {
  return file.endsWith(".css") ? sourceOf(file) : styleBlockOf(file);
}

function cssImportSpecifier(params: string): string {
  const match = params.match(/(?:url\(\s*)?["']?([^"'()\s]+)["']?\s*\)?/);
  if (!match) throw new Error(`unparseable CSS @import: ${params}`);
  return match[1]!;
}

interface ResolvedStyle {
  css: string;
  files: string[];
}

function resolveStyle(file: string, seen = new Set<string>()): ResolvedStyle {
  if (seen.has(file)) throw new Error(`circular CSS @import involving ${file}`);
  seen.add(file);
  const root = postcss.parse(cssSourceOf(file));
  const parts: string[] = [];
  const files: string[] = [file];
  for (const node of root.nodes) {
    if (node.type === "atrule" && node.name === "import") {
      const specifier = cssImportSpecifier((node as AtRule).params);
      if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
        throw new Error(`${file} uses the non-relative CSS @import "${specifier}"`);
      }
      const target = posix.normalize(
        posix.join(posix.dirname(file), specifier),
      );
      const resolved = resolveStyle(target, new Set(seen));
      parts.push(resolved.css);
      files.push(...resolved.files);
    } else {
      parts.push(node.toString());
    }
  }
  return { css: parts.join("\n"), files: [...new Set(files)] };
}

function parseStyle(file: string) {
  return postcss.parse(resolveStyle(file).css);
}

function declarationsForSelector(selector: string, root: Root): Declaration[] {
  const declarations: Declaration[] = [];
  root.walkRules((rule: Rule) => {
    if (!rule.selectors.map((part) => part.trim()).includes(selector)) return;
    rule.walkDecls((declaration: Declaration) => {
      declarations.push(declaration);
    });
  });
  return declarations;
}

function stripVarReferences(value: string): string {
  let current = value;
  let previous = "";
  while (current !== previous) {
    previous = current;
    current = current.replace(/var\([^()]*\)/gi, " ");
  }
  return current;
}

function rawColour(value: string): string | null {
  const stripped = stripVarReferences(value).replace(ALLOWED_KEYWORDS, " ");
  const hex = stripped.match(/#[0-9a-fA-F]{3,8}\b/);
  if (hex) return hex[0];
  const fn = stripped.match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i);
  if (fn) return fn[0];
  for (const name of NAMED_COLOURS) {
    if (new RegExp(`\\b${name}\\b`, "i").test(stripped)) return name;
  }
  return null;
}

function declarationBlock(selector: string, css: string): string {
  const start = css.indexOf(selector);
  if (start === -1) {
    throw new Error(`tokens.css is missing the selector "${selector}"`);
  }
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

function blockDeclarations(css: string, selector: string): Map<string, string> {
  const declarations = new Map<string, string>();
  postcss.parse(css).walkRules((rule: Rule) => {
    if (rule.selector.trim() !== selector) return;
    rule.walkDecls((declaration: Declaration) => {
      declarations.set(declaration.prop, declaration.value.trim());
    });
  });
  return declarations;
}

function declaredProperties(css: string): Set<string> {
  const props = new Set<string>();
  postcss.parse(css).walkDecls((declaration: Declaration) => {
    props.add(declaration.prop);
  });
  return props;
}

describe("theme contract", () => {
  it("uses no raw colour literals in colour declarations", () => {
    for (const file of COMPONENTS) {
      parseStyle(file).walkDecls((declaration: Declaration) => {
        if (declaration.prop.startsWith("--")) return;
        if (!COLOUR_PROPERTIES.has(declaration.prop)) return;
        const literal = rawColour(declaration.value);
        expect(
          literal,
          `${file}: "${declaration.prop}: ${declaration.value}" uses the raw colour "${literal}"`,
        ).toBeNull();
      });
    }
  });

  it("only consumes documented host tokens and declares them in tokens.css", () => {
    const tokensCss = readFileSync(
      resolve(SOURCE_ROOT, "assets/css/tokens.css"),
      "utf8",
    );
    const declared = declaredProperties(tokensCss);

    for (const file of COMPONENTS) {
      const css = resolveStyle(file).css;
      for (const [, token] of css.matchAll(/var\(\s*--(color-[\w-]+)/g)) {
        expect(
          HOST_TOKENS.has(token!),
          `${file} references the undocumented host token --${token}`,
        ).toBe(true);
        if (OPTIONAL_HOST_TOKENS.has(token!)) continue;
        expect(
          declared.has(`--${token}`),
          `${file} references --${token}, which assets/css/tokens.css does not define`,
        ).toBe(true);
      }
    }
  });

  it("ships --color-on-primary in the light and both dark token blocks", () => {
    const tokensCss = readFileSync(
      resolve(SOURCE_ROOT, "assets/css/tokens.css"),
      "utf8",
    );
    for (const [label, selector] of [
      ["light", ":root {"],
      ["dark", ':root[data-theme="dark"] {'],
      ["dark (prefers-color-scheme)", ':root:not([data-theme="light"]) {'],
    ] as const) {
      const block = declarationBlock(selector, tokensCss);
      expect(block, `${label} is missing --color-on-primary`).toContain(
        "--color-on-primary:",
      );
    }
  });

  it("bridges spacing through --lc-space", () => {
    for (const file of COMPONENTS) {
      const root = parseStyle(file);
      const bridges: string[] = [];
      root.walkDecls(/^--lc-space$/, (declaration: Declaration) => {
        bridges.push(declaration.value);
      });
      expect(
        bridges.join(" "),
        `${file} must define --lc-space: var(--space-base, var(--space-md, 1rem))`,
      ).toContain("var(--space-base, var(--space-md, 1rem))");

      root.walkDecls((declaration: Declaration) => {
        if (declaration.prop.startsWith("--lc-space")) return;
        expect(
          declaration.value,
          `${file}: "${declaration.prop}" bypasses the --lc-space bridge`,
        ).not.toMatch(/var\(\s*--space-/);
      });
    }
  });

  it("defines the lc-theme layer in every component", () => {
    for (const file of COMPONENTS) {
      let defined = false;
      parseStyle(file).walkRules((rule: Rule) => {
        if (rule.selectors.includes(".lc-theme")) defined = true;
      });
      expect(defined, `${file} must define the .lc-theme token layer`).toBe(
        true,
      );
    }
  });

  it("declares every --lc-* variable it consumes", () => {
    for (const file of COMPONENTS) {
      const css = resolveStyle(file).css;
      const declared = declaredProperties(css);
      for (const [, token] of css.matchAll(/var\(\s*--(lc-[\w-]+)/g)) {
        expect(
          declared.has(`--${token}`),
          `${file} consumes --${token} without declaring it`,
        ).toBe(true);
      }
    }
  });

  it("keeps card chrome on the --card variant so plain drops it", () => {
    for (const [file, base] of Object.entries(CARD_CLASSES)) {
      const root = parseStyle(file);
      const baseDeclarations = declarationsForSelector(`.${base}`, root);
      const cardDeclarations = declarationsForSelector(`.${base}--card`, root);
      expect(
        baseDeclarations.length,
        `${file} must define .${base}`,
      ).toBeGreaterThan(0);
      expect(
        cardDeclarations.length,
        `${file} must define .${base}--card`,
      ).toBeGreaterThan(0);

      const cardProps = new Set(cardDeclarations.map(({ prop }) => prop));
      const baseProps = new Set(baseDeclarations.map(({ prop }) => prop));

      for (const prop of CARD_CHROME) {
        expect(
          cardProps.has(prop),
          `${file}: .${base}--card must declare ${prop}`,
        ).toBe(true);
        expect(
          baseProps.has(prop),
          `${file}: .${base} must not declare ${prop}; plain would keep card chrome`,
        ).toBe(false);
      }
    }
  });

  it("imports the shared login-code stylesheet and keeps .lc-theme there", () => {
    const sharedRoot = postcss.parse(sourceOf(SHARED_LOGIN_CODE_STYLESHEET));
    let sharedDefinesTheme = false;
    sharedRoot.walkRules((rule: Rule) => {
      if (rule.selectors.map((part) => part.trim()).includes(".lc-theme")) {
        sharedDefinesTheme = true;
      }
    });
    expect(
      sharedDefinesTheme,
      `${SHARED_LOGIN_CODE_STYLESHEET} must define the .lc-theme token layer`,
    ).toBe(true);

    for (const file of COMPONENTS) {
      const ownRoot = postcss.parse(styleBlockOf(file));
      const imports: string[] = [];
      ownRoot.walkAtRules("import", (atRule: AtRule) => {
        imports.push(cssImportSpecifier(atRule.params));
      });
      expect(
        imports,
        `${file} must import ${SHARED_LOGIN_CODE_STYLESHEET} relatively`,
      ).toContain("../assets/css/login-code.css");

      let ownsTheme = false;
      ownRoot.walkRules((rule: Rule) => {
        if (rule.selectors.map((part) => part.trim()).includes(".lc-theme")) {
          ownsTheme = true;
        }
      });
      expect(
        ownsTheme,
        `${file} must not define .lc-theme; the shared stylesheet owns it`,
      ).toBe(false);
    }
  });

  it("declares no unused --lc-* variables across the login-code family", () => {
    const declared = new Set<string>();
    const consumed = new Set<string>();
    for (const file of COMPONENTS) {
      const css = resolveStyle(file).css;
      postcss.parse(css).walkDecls((declaration: Declaration) => {
        if (declaration.prop.startsWith("--lc-")) declared.add(declaration.prop);
      });
      for (const [, token] of css.matchAll(/var\(\s*--(lc-[\w-]+)/g)) {
        consumed.add(`--${token}`);
      }
    }

    for (const token of declared) {
      expect(
        consumed.has(token),
        `${token} is declared but never consumed in the login-code family`,
      ).toBe(true);
    }
  });

  it("keeps the two dark palette blocks in sync", () => {
    const tokensCss = readFileSync(
      resolve(SOURCE_ROOT, "assets/css/tokens.css"),
      "utf8",
    );
    const explicit = blockDeclarations(tokensCss, ':root[data-theme="dark"]');
    const media = blockDeclarations(
      tokensCss,
      ':root:not([data-theme="light"])',
    );
    expect(explicit.size).toBeGreaterThan(0);
    expect(media.size).toBeGreaterThan(0);
    expect([...media.keys()].sort()).toEqual([...explicit.keys()].sort());
    for (const [property, value] of explicit) {
      expect(
        media.get(property),
        `${property} must match between the two dark blocks`,
      ).toBe(value);
    }
  });

  it("exports the shipped assets for direct stylesheet imports", () => {
    const manifest = JSON.parse(
      readFileSync(resolve(SOURCE_ROOT, "package.json"), "utf8"),
    ) as { exports?: Record<string, string> };
    expect(manifest.exports?.["./assets/*"]).toBe("./assets/*");
  });
});

describe("app update notice theme contract", () => {
  const FILE = "components/AppUpdateNotice.vue";
  const INTERNAL_TOKENS = [
    ["text", "--color-text"],
    ["surface", "--color-surface-raised"],
    ["border", "--color-border"],
    ["primary", "--color-primary"],
    ["on-primary", "--color-on-primary"],
  ] as const;

  it("falls back to light-dark() values for token-less hosts", () => {
    const css = styleBlockOf(FILE);
    expect(css).toMatch(/@supports \(color: light-dark\(#000, #fff\)\)/);

    for (const [name, host] of INTERNAL_TOKENS) {
      const mapping = new RegExp(
        `--app-update-notice-${name}:\\s*var\\(\\s*${host}\\s*,\\s*light-dark\\([^()]*\\)\\s*\\)`,
      );
      expect(
        css,
        `${FILE} must map ${host} to --app-update-notice-${name} with a light-dark() fallback`,
      ).toMatch(mapping);
    }
  });

  it("consumes only documented host tokens and declares them in tokens.css", () => {
    const tokensCss = readFileSync(
      resolve(SOURCE_ROOT, "assets/css/tokens.css"),
      "utf8",
    );
    const declared = declaredProperties(tokensCss);

    for (const [, token] of styleBlockOf(FILE).matchAll(
      /var\(\s*--(color-[\w-]+)/g,
    )) {
      expect(
        HOST_TOKENS.has(token!),
        `${FILE} references the undocumented host token --${token}`,
      ).toBe(true);
      expect(
        declared.has(`--${token}`),
        `${FILE} references --${token}, which assets/css/tokens.css does not define`,
      ).toBe(true);
    }
  });

  it("declares every internal token it consumes", () => {
    const css = styleBlockOf(FILE);
    const declared = declaredProperties(css);

    for (const [, token] of css.matchAll(
      /var\(\s*--(app-update-notice-[\w-]+)/g,
    )) {
      expect(
        declared.has(`--${token}`),
        `${FILE} consumes --${token} without declaring it`,
      ).toBe(true);
    }
  });

  it("uses no raw colour literals in colour declarations", () => {
    parseStyle(FILE).walkDecls((declaration: Declaration) => {
      if (declaration.prop.startsWith("--")) return;
      if (!COLOUR_PROPERTIES.has(declaration.prop)) return;
      const literal = rawColour(declaration.value);
      expect(
        literal,
        `${FILE}: "${declaration.prop}: ${declaration.value}" uses the raw colour "${literal}"`,
      ).toBeNull();
    });
  });
});

describe("alert messages theme contract", () => {
  const FILE = "components/AlertMessages.vue";
  const LIGHT_DARK = String.raw`light-dark\((?:[^()]|\([^()]*\))*\)`;
  const INTERNAL_TOKENS: Array<[string, string | null]> = [
    ["success", "--color-success"],
    ["on-success", "--color-on-success"],
    ["warning", "--color-warning"],
    ["on-warning", "--color-on-warning"],
    ["error", "--color-error"],
    ["on-error", "--color-on-error"],
    ["neutral", null],
    ["dismiss-hover", null],
  ];

  it("falls back to light-dark() values for token-less hosts", () => {
    const css = styleBlockOf(FILE);
    expect(css).toMatch(/@supports \(color: light-dark\(#000, #fff\)\)/);

    for (const [name, host] of INTERNAL_TOKENS) {
      const mapping = host
        ? new RegExp(
            `--alert-message-${name}:\\s*var\\(\\s*${host}\\s*,\\s*${LIGHT_DARK}\\s*\\)`,
          )
        : new RegExp(`--alert-message-${name}:\\s*${LIGHT_DARK}`);
      expect(
        css,
        host
          ? `${FILE} must map ${host} to --alert-message-${name} with a light-dark() fallback`
          : `${FILE} must give --alert-message-${name} a light-dark() fallback`,
      ).toMatch(mapping);
    }
  });

  it("consumes only documented host tokens and declares them in tokens.css", () => {
    const tokensCss = readFileSync(
      resolve(SOURCE_ROOT, "assets/css/tokens.css"),
      "utf8",
    );
    const declared = declaredProperties(tokensCss);

    for (const [, token] of styleBlockOf(FILE).matchAll(
      /var\(\s*--(color-[\w-]+)/g,
    )) {
      expect(
        HOST_TOKENS.has(token!),
        `${FILE} references the undocumented host token --${token}`,
      ).toBe(true);
      expect(
        declared.has(`--${token}`),
        `${FILE} references --${token}, which assets/css/tokens.css does not define`,
      ).toBe(true);
    }
  });

  it("declares every internal token it consumes", () => {
    const css = styleBlockOf(FILE);
    const declared = declaredProperties(css);

    for (const [, token] of css.matchAll(/var\(\s*--(alert-message-[\w-]+)/g)) {
      expect(
        declared.has(`--${token}`),
        `${FILE} consumes --${token} without declaring it`,
      ).toBe(true);
    }
  });

  it("uses no raw colour literals in colour declarations", () => {
    parseStyle(FILE).walkDecls((declaration: Declaration) => {
      if (declaration.prop.startsWith("--")) return;
      if (!COLOUR_PROPERTIES.has(declaration.prop)) return;
      const literal = rawColour(declaration.value);
      expect(
        literal,
        `${FILE}: "${declaration.prop}: ${declaration.value}" uses the raw colour "${literal}"`,
      ).toBeNull();
    });
  });
});

describe("offline banner theme contract", () => {
  const FILE = "components/OfflineBanner.vue";
  const INTERNAL_TOKENS = [
    ["text", "--color-on-warning"],
    ["surface", "--color-warning"],
  ] as const;

  it("falls back to light-dark() values for token-less hosts", () => {
    const css = styleBlockOf(FILE);
    expect(css).toMatch(/@supports \(color: light-dark\(#000, #fff\)\)/);

    for (const [name, host] of INTERNAL_TOKENS) {
      const mapping = new RegExp(
        `--offline-banner-${name}:\\s*var\\(\\s*${host}\\s*,\\s*light-dark\\([^()]*\\)\\s*\\)`,
      );
      expect(
        css,
        `${FILE} must map ${host} to --offline-banner-${name} with a light-dark() fallback`,
      ).toMatch(mapping);
    }
  });

  it("consumes only documented host tokens and declares them in tokens.css", () => {
    const tokensCss = readFileSync(
      resolve(SOURCE_ROOT, "assets/css/tokens.css"),
      "utf8",
    );
    const declared = declaredProperties(tokensCss);

    for (const [, token] of styleBlockOf(FILE).matchAll(
      /var\(\s*--(color-[\w-]+)/g,
    )) {
      expect(
        HOST_TOKENS.has(token!),
        `${FILE} references the undocumented host token --${token}`,
      ).toBe(true);
      expect(
        declared.has(`--${token}`),
        `${FILE} references --${token}, which assets/css/tokens.css does not define`,
      ).toBe(true);
    }
  });

  it("declares every internal token it consumes", () => {
    const css = styleBlockOf(FILE);
    const declared = declaredProperties(css);

    for (const [, token] of css.matchAll(/var\(\s*--(offline-banner-[\w-]+)/g)) {
      expect(
        declared.has(`--${token}`),
        `${FILE} consumes --${token} without declaring it`,
      ).toBe(true);
    }
  });
});
