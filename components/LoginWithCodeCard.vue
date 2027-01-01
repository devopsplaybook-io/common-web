<template>
  <section
    class="login-with-code-card lc-theme"
    :class="variantClass"
    :aria-labelledby="titleId"
  >
    <component :is="titleTag" :id="titleId" class="login-with-code-title">
      {{ copy.title }}
    </component>
    <p class="login-with-code-instructions">{{ copy.instructions }}</p>

    <template v-if="!unavailable">
      <div v-if="showCode" class="login-with-code-display">
        <p class="login-with-code-label" aria-hidden="true">
          {{ copy.codeLabel }}
        </p>
        <code class="login-with-code-value" aria-hidden="true">
          {{ loginCode.formattedCode.value }}
        </code>
        <span class="login-with-code-sr-only">{{ spelledCode }}</span>
        <button
          type="button"
          class="login-with-code-copy"
          @click="copyCode"
        >
          {{ copied ? copy.copied : copy.copy }}
        </button>
      </div>

      <p v-if="showCountdowns" class="login-with-code-countdown">
        <span v-if="refreshText">{{ refreshText }}</span>
        <span v-if="refreshText && expiryText" aria-hidden="true"> · </span>
        <span v-if="expiryText">{{ expiryText }}</span>
      </p>
    </template>

    <p
      :id="statusId"
      class="login-with-code-status"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {{ statusText }}
    </p>

    <div class="login-with-code-actions">
      <button
        v-if="canCancel"
        type="button"
        class="login-with-code-button login-with-code-button-secondary"
        @click="handleCancel"
      >
        {{ copy.cancel }}
      </button>
      <button
        v-if="canRetry"
        type="button"
        class="login-with-code-button login-with-code-button-primary"
        @click="handleRetry"
      >
        {{ copy.retry }}
      </button>
      <button
        type="button"
        class="login-with-code-button login-with-code-button-link"
        @click="emitUsePassword"
      >
        {{ copy.usePassword }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { useLoginCode } from "../composables/useLoginCode";
import type { LoginCodeService } from "../services/LoginCodeService";

interface LoginWithCodeCardLabels {
  title: string;
  instructions: string;
  codeLabel: string;
  preparing: string;
  waiting: string;
  approved: string;
  expired: string;
  cancelled: string;
  error: string;
  unavailable: string;
  refreshIn: string;
  expiresIn: string;
  copy: string;
  copied: string;
  cancel: string;
  usePassword: string;
  retry: string;
}

const DEFAULT_LABELS: LoginWithCodeCardLabels = {
  title: "Sign in with a code",
  instructions:
    "Enter this code on a device where you are already signed in, or scan the flow from that device.",
  codeLabel: "Login code",
  preparing: "Preparing a code…",
  waiting: "Waiting for approval",
  approved: "Approved",
  expired: "Code expired",
  cancelled: "Login cancelled",
  error: "Something went wrong",
  unavailable: "Login with a code is unavailable. Use your password instead.",
  refreshIn: "New code in {seconds}s",
  expiresIn: "Expires in {seconds}s",
  copy: "Copy code",
  copied: "Copied",
  cancel: "Cancel",
  usePassword: "Use password instead",
  retry: "Try again",
};

const props = withDefaults(
  defineProps<{
    service?: LoginCodeService;
    onSession?: (token: string, user: unknown) => void | Promise<void>;
    autoStart?: boolean;
    labels?: Partial<LoginWithCodeCardLabels>;
    variant?: "card" | "plain";
    headingLevel?: 2 | 3 | 4;
  }>(),
  {
    service: undefined,
    onSession: undefined,
    autoStart: true,
    labels: undefined,
    variant: "card",
    headingLevel: 2,
  },
);

const emit = defineEmits<{
  approved: [payload: { token: string; user: unknown }];
  cancel: [];
  "use-password": [];
}>();

const copy = computed<LoginWithCodeCardLabels>(() => ({
  ...DEFAULT_LABELS,
  ...props.labels,
}));

const loginCode = useLoginCode({
  service: () => props.service,
  onSession: handleSession,
});

const uid = useId();
const titleId = `login-with-code-title-${uid}`;
const statusId = `login-with-code-status-${uid}`;

const titleTag = computed(() => `h${props.headingLevel}` as "h2" | "h3" | "h4");
const variantClass = computed(() => `login-with-code-card--${props.variant}`);

const copied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | null = null;

const unavailable = computed(() => {
  const capabilities = loginCode.capabilities.value;
  return (
    capabilities !== null && (!capabilities.enabled || !capabilities.available)
  );
});

const showCode = computed(
  () => !unavailable.value && loginCode.code.value !== null,
);

const showCountdowns = computed(
  () => loginCode.status.value === "waiting" && !unavailable.value,
);

const canCancel = computed(
  () =>
    loginCode.status.value === "creating" ||
    loginCode.status.value === "waiting",
);

const canRetry = computed(() => {
  const status = loginCode.status.value;
  return (
    !unavailable.value &&
    (status === "error" || status === "expired" || status === "cancelled")
  );
});

const statusText = computed(() => {
  if (unavailable.value) return copy.value.unavailable;
  switch (loginCode.status.value) {
    case "approved":
      return copy.value.approved;
    case "expired":
      return copy.value.expired;
    case "cancelled":
      return copy.value.cancelled;
    case "error":
      return copy.value.error;
    case "waiting":
      return copy.value.waiting;
    default:
      return copy.value.preparing;
  }
});

const refreshText = computed(() =>
  formatSeconds(copy.value.refreshIn, loginCode.secondsUntilRefresh.value),
);

const expiryText = computed(() =>
  formatSeconds(copy.value.expiresIn, loginCode.secondsUntilExpiry.value),
);

const spelledCode = computed(() => {
  const value = loginCode.code.value;
  if (!value) return "";
  return `${copy.value.codeLabel}: ${value.split("").join(" ")}`;
});

function formatSeconds(template: string, seconds: number | null): string | null {
  if (seconds === null) return null;
  return template.replace("{seconds}", String(seconds));
}

async function handleSession(token: string, user: unknown): Promise<void> {
  try {
    await props.onSession?.(token, user);
  } finally {
    emit("approved", { token, user });
  }
}

async function copyCode(): Promise<void> {
  const value = loginCode.code.value;
  if (!value) return;
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (!clipboard?.writeText) return;

  try {
    await clipboard.writeText(value);
  } catch {
    return;
  }
  copied.value = true;
  if (copyTimer !== null) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyTimer = null;
    copied.value = false;
  }, 2000);
}

async function handleCancel(): Promise<void> {
  await loginCode.cancel();
  emit("cancel");
}

function handleRetry(): void {
  void loginCode.retry();
}

function emitUsePassword(): void {
  emit("use-password");
}

onMounted(() => {
  if (props.autoStart) void loginCode.start();
});

watch(
  () => props.service,
  () => {
    if (props.autoStart) void loginCode.start();
  },
);

onUnmounted(() => {
  if (copyTimer !== null) {
    clearTimeout(copyTimer);
    copyTimer = null;
  }
});
</script>

<style scoped>
@import "../assets/css/login-code.css";

.login-with-code-instructions {
  margin: 0 0 var(--lc-space);
  color: var(--lc-muted);
  font-size: var(--text-sm, 0.875rem);
}

.login-with-code-display {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--lc-space-sm);
  padding: var(--lc-space);
  margin-bottom: var(--lc-space);
  background: var(--lc-raised);
  border-radius: var(--radius-md, 0.375rem);
}

.login-with-code-label {
  margin: 0;
  color: var(--lc-muted);
  font-size: var(--text-sm, 0.875rem);
}

.login-with-code-value {
  --lc-code-font-size: 2.5rem;
  --lc-code-letter-spacing: 0.15em;
  color: var(--lc-text);
  font-family: ui-monospace, "SFMono-Regular", "Consolas", monospace;
  font-size: var(--lc-code-font-size);
  font-weight: 700;
  letter-spacing: var(--lc-code-letter-spacing);
  line-height: 1.2;
  white-space: nowrap;
}

.login-with-code-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.login-with-code-copy {
  padding: var(--lc-space-xs) var(--lc-space);
  color: var(--lc-text);
  font: inherit;
  font-size: var(--text-sm, 0.875rem);
  background: var(--lc-surface);
  border: 1px solid var(--lc-border);
  border-radius: var(--radius-sm, 0.25rem);
  cursor: pointer;
}

.login-with-code-copy:focus-visible {
  outline: 2px solid var(--lc-primary);
  outline-offset: 2px;
}

.login-with-code-countdown {
  margin: 0 0 var(--lc-space);
  color: var(--lc-muted);
  font-size: var(--text-sm, 0.875rem);
  text-align: center;
}

.login-with-code-status {
  margin: 0 0 var(--lc-space);
  color: var(--lc-text);
  font-weight: 600;
}

.login-with-code-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--lc-space-sm);
  align-items: center;
}

.login-with-code-button-link {
  padding-right: var(--lc-space-xs);
  padding-left: var(--lc-space-xs);
  color: var(--lc-primary);
  background: transparent;
  border: 1px solid transparent;
  text-decoration: underline;
}
</style>
