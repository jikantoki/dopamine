<template lang="pug">
.wait
  .wait-wrap
    img.splash-img(src="/icon.png" alt="Dopamine")
    p.splash-title Dopamine
    p.splash-subtitle Subsonic & Local Audio Player
</template>

<script setup lang="ts"></script>

<style lang="scss" scoped>
.wait-wrap {
  position: fixed;
  z-index: 9999;
  inset: 0;
  background-color: rgb(var(--v-theme-background));
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;

  .splash-img {
    width: 96px;
    height: 96px;
    border-radius: 24px;
    box-shadow: 0 16px 48px rgba(var(--v-theme-primary), 0.45);
    animation: pulse 1.2s ease-in-out infinite;
  }

  .splash-title {
    margin: 20px 0 0;
    font-size: 1.8rem;
    font-weight: 900;
    letter-spacing: 0.04em;
  }

  .splash-subtitle {
    margin: 4px 0 0;
    font-size: 0.8rem;
    opacity: 0.6;
  }
}

@keyframes pulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.06);
  }
}
</style>
