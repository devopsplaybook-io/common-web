<template>
  <div
    class="loading-indicator"
    :class="{ 'loading-indicator-small': size === 'small' }"
    role="status"
    aria-live="polite"
    :aria-label="label"
  />
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: "small" | "large"; label?: string }>(), {
  size: "large",
  label: "Loading",
});
</script>

<style>
.loading-indicator {
  --loading-color: currentColor;
  --loading-gradient: no-repeat linear-gradient(var(--loading-color) 0 0);
  --loading-width: 15%;
  --loading-min-width: 2rem;
  --loading-margin: 20% auto;
  --loading-duration: 2s;
  width: var(--loading-width);
  min-width: var(--loading-min-width);
  margin: var(--loading-margin);
  aspect-ratio: 1;
  background:
    var(--loading-gradient) 0% 50%,
    var(--loading-gradient) 50% 50%,
    var(--loading-gradient) 100% 50%;
  background-size: 20% 100%;
}

.loading-indicator-small {
  --loading-width: 3rem;
  --loading-small-margin: 0.5rem;
  width: var(--loading-width);
  margin-top: var(--loading-small-margin);
  margin-bottom: var(--loading-small-margin);
}

@media (prefers-reduced-motion: no-preference) {
  .loading-indicator {
    animation: dpb-loading var(--loading-duration) infinite linear;
  }
}

@keyframes dpb-loading {
  0%,
  100% {
    background-size:
      20% 100%,
      20% 100%,
      20% 100%;
  }
  33% {
    background-size:
      20% 10%,
      20% 100%,
      20% 100%;
  }
  50% {
    background-size:
      20% 100%,
      20% 10%,
      20% 100%;
  }
  66% {
    background-size:
      20% 100%,
      20% 100%,
      20% 10%;
  }
}
</style>
