import { acceptHMRUpdate, defineStore } from "pinia";
import { onScopeDispose, ref } from "vue";
import { EventBus, EventTypes } from "../composables/EventBus";
import {
  AUTH_TOKEN_KEY,
  AuthService,
  LEGACY_TOKEN_KEYS,
} from "../services/AuthService";

const AUTH_STORAGE_KEYS: readonly string[] = [
  AUTH_TOKEN_KEY,
  ...LEGACY_TOKEN_KEYS,
];

let storageSyncRegistered = false;

function registerStorageSync(): void {
  if (storageSyncRegistered) return;
  storageSyncRegistered = true;
  window.addEventListener("storage", (event) => {
    if (event.key === null || AUTH_STORAGE_KEYS.includes(event.key)) {
      EventBus.emit(EventTypes.AUTH_UPDATED, undefined);
    }
  });
}

export function createAuthenticationStore() {
  return defineStore("AuthenticationStore", () => {
    const isAuthenticated = ref(false);

    async function refreshAuthentication(): Promise<void> {
      isAuthenticated.value = await AuthService.isAuthenticated();
    }

    async function ensureAuthenticated(): Promise<boolean> {
      await refreshAuthentication();
      return isAuthenticated.value;
    }

    if (typeof window !== "undefined") {
      const handleAuthUpdated = () => {
        void refreshAuthentication();
      };
      EventBus.on(EventTypes.AUTH_UPDATED, handleAuthUpdated);
      onScopeDispose(() => {
        EventBus.off(EventTypes.AUTH_UPDATED, handleAuthUpdated);
      });
      registerStorageSync();
    }

    return { isAuthenticated, ensureAuthenticated, refreshAuthentication };
  });
}

export const AuthenticationStore = createAuthenticationStore();

if (import.meta.hot) {
  import.meta.hot.accept(
    acceptHMRUpdate(AuthenticationStore, import.meta.hot),
  );
}
