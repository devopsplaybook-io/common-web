// @vitest-environment node
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EventBus,
  EventTypes,
} from "@devopsplaybook.io/common-web/composables/EventBus";
import { AuthService } from "@devopsplaybook.io/common-web/services/AuthService";
import { BrowserStorage } from "@devopsplaybook.io/common-web/services/BrowserStorage";
import Config from "@devopsplaybook.io/common-web/services/Config";
import { PreferencesService } from "@devopsplaybook.io/common-web/services/PreferencesService";
import { RefreshIntervalService } from "@devopsplaybook.io/common-web/services/RefreshIntervalService";
import { AuthenticationStore } from "@devopsplaybook.io/common-web/stores/AuthenticationStore";

function defineGlobal(name: string, value: unknown): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
  return () => {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  };
}

function installFakeLocalStorage(): {
  storage: {
    getItem: ReturnType<typeof vi.fn>;
    setItem: ReturnType<typeof vi.fn>;
    removeItem: ReturnType<typeof vi.fn>;
  };
  restore: () => void;
} {
  const storage = {
    getItem: vi.fn(() => "stored-token"),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(),
    length: 0,
  };
  return { storage, restore: defineGlobal("localStorage", storage) };
}

function expectStorageIgnored(storage: {
  getItem: ReturnType<typeof vi.fn>;
  setItem: ReturnType<typeof vi.fn>;
  removeItem: ReturnType<typeof vi.fn>;
}): void {
  expect(BrowserStorage.get("density")).toBeNull();
  BrowserStorage.set("density", "compact");
  BrowserStorage.remove("density");
  expect(PreferencesService.get("density")).toBeNull();
  PreferencesService.set("density", "compact");
  PreferencesService.remove("density");
  expect(RefreshIntervalService.get()).toBe(RefreshIntervalService.DEFAULT);
  RefreshIntervalService.set("5000");
  expect(() => RefreshIntervalService.set("abc")).toThrow(TypeError);

  expect(storage.getItem).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
}

async function expectAuthStorageIgnored(storage: {
  getItem: ReturnType<typeof vi.fn>;
  setItem: ReturnType<typeof vi.fn>;
  removeItem: ReturnType<typeof vi.fn>;
}): Promise<void> {
  await expect(AuthService.getToken()).resolves.toBeNull();
  await expect(AuthService.isAuthenticated()).resolves.toBe(false);
  await expect(AuthService.getAuthHeader()).resolves.toEqual({});
  await expect(AuthService.saveToken("token")).resolves.toBeUndefined();
  await expect(AuthService.removeToken()).resolves.toBeUndefined();
  await expect(AuthService.removeToken("token")).resolves.toBeUndefined();
  expect(storage.getItem).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
}

afterEach(() => {
  Config.reset();
  EventBus.all.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SSR storage access", () => {
  it("ignores a server-exposed global localStorage without browser globals", async () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
    const { storage, restore } = installFakeLocalStorage();
    try {
      expectStorageIgnored(storage);
      await expectAuthStorageIgnored(storage);
    } finally {
      restore();
    }
  });

  it("ignores storage when a server runtime defines window but no document", async () => {
    const { storage, restore } = installFakeLocalStorage();
    const restoreWindow = defineGlobal("window", {
      localStorage: storage,
      location: { origin: "https://app.example.com" },
    });
    try {
      expect(typeof document).toBe("undefined");
      expectStorageIgnored(storage);
      await expectAuthStorageIgnored(storage);
    } finally {
      restoreWindow();
      restore();
    }
  });

  it("keeps the authentication store inert without a browser", () => {
    setActivePinia(createPinia());
    const listenerCount = () =>
      EventBus.all.get(EventTypes.AUTH_UPDATED)?.length ?? 0;
    const before = listenerCount();

    const authentication = AuthenticationStore();
    expect(listenerCount()).toBe(before);
    expect(authentication.isAuthenticated).toBe(false);

    expect(() => authentication.$dispose()).not.toThrow();
    expect(listenerCount()).toBe(before);
  });
});
