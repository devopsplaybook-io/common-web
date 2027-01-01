<template>
  <div class="login-code-input lc-theme">
    <label class="login-code-input-label" :for="inputId">{{ label }}</label>
    <input
      :id="inputId"
      class="login-code-input-field"
      :class="{ 'login-code-input-field-invalid': Boolean(error) }"
      type="text"
      :value="modelValue"
      :maxlength="length"
      autocomplete="off"
      spellcheck="false"
      autocapitalize="characters"
      inputmode="text"
      :disabled="disabled"
      :aria-label="accessibleName"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="error ? errorId : undefined"
      @input="onInput"
      @paste="onPaste"
      @keydown.enter.prevent="onEnter"
    />
    <p v-if="error" :id="errorId" class="login-code-input-error" role="alert">
      {{ error }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from "vue";
import { normalizeLoginCode } from "../composables/loginCode";

const props = withDefaults(
  defineProps<{
    modelValue: string;
    label?: string;
    error?: string;
    disabled?: boolean;
    length?: number;
    id?: string;
  }>(),
  {
    label: "Login code",
    error: undefined,
    disabled: false,
    length: 8,
    id: undefined,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
  submit: [];
}>();

const generatedId = useId();
const inputId = computed(() => props.id ?? generatedId);
const errorId = computed(() => `${inputId.value}-error`);

const accessibleName = computed(() => {
  if (!props.modelValue) return props.label;
  const spelled = props.modelValue.split("").join(" ");
  return `${props.label}: ${spelled}`;
});

function onInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  const normalized = normalizeLoginCode(target.value).slice(0, props.length);
  // Keep the DOM in sync when the normalized value equals the current model
  // (for example a rejected digit), where Vue would skip the re-render.
  if (target.value !== normalized) target.value = normalized;
  emit("update:modelValue", normalized);
}

function onPaste(event: ClipboardEvent): void {
  // Embedded/mobile browsers can fire paste without clipboardData; keep the
  // native paste and let onInput normalise the inserted text.
  if (!event.clipboardData) return;
  event.preventDefault();
  const target = event.target as HTMLInputElement;
  const text = event.clipboardData.getData("text");
  const start = target.selectionStart ?? target.value.length;
  const end = target.selectionEnd ?? start;
  const merged = `${target.value.slice(0, start)}${text}${target.value.slice(end)}`;
  const normalized = normalizeLoginCode(merged).slice(0, props.length);
  target.value = normalized;
  emit("update:modelValue", normalized);
}

function onEnter(): void {
  if (normalizeLoginCode(props.modelValue).slice(0, props.length).length === props.length) emit("submit");
}
</script>

<style scoped>
@import "../assets/css/login-code.css";

.login-code-input {
  display: flex;
  flex-direction: column;
  gap: var(--lc-space-xs);
  margin-bottom: var(--lc-space);
}

.login-code-input-label {
  color: var(--lc-text);
  font-size: var(--text-sm, 0.875rem);
  font-weight: 600;
}

.login-code-input-field {
  --lc-input-letter-spacing: 0.2em;
  width: 100%;
  padding: var(--lc-space-sm) var(--lc-space);
  color: var(--lc-text);
  font-family: ui-monospace, "SFMono-Regular", "Consolas", monospace;
  font-size: var(--text-xl, 1.25rem);
  letter-spacing: var(--lc-input-letter-spacing);
  text-transform: uppercase;
  background: var(--lc-surface);
  border: 2px solid var(--lc-border);
  border-radius: var(--radius-md, 0.375rem);
}

.login-code-input-field:focus-visible {
  outline: 2px solid var(--lc-primary);
  outline-offset: 2px;
}

.login-code-input-field-invalid {
  border-color: var(--lc-danger);
}

.login-code-input-field:disabled {
  color: var(--lc-muted);
  background: var(--lc-raised);
  cursor: not-allowed;
}

.login-code-input-error {
  margin: 0;
}
</style>
