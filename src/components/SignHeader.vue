<template>
  <header>
    <div class="wrap"><slot /></div>
  </header>
</template>

<style scoped>
header {
  --focus: var(--accent);
  --bar: var(--accent);
  --track: rgb(255 255 255 / 15%);
  padding-block: calc(16px + env(safe-area-inset-top)) 16px;
  background: var(--sign);
  color: #fff;
}
/* For page titles. The list view styles its own heading. */
:slotted(.title) {
  margin: 0;
  font: 700 36px/1.1 var(--condensed);
}
</style>
