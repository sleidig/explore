<template>
  <!-- For links that lead to different views of the same. -->
  <nav><slot /></nav>
</template>

<style scoped>
nav {
  display: flex;
}
:slotted(a) {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 8px 16px;
  border: 2px solid rgb(255 255 255 / 35%);
  border-radius: 22px;
  color: #fff;
  font: 700 19px/1 var(--condensed);
  text-decoration: none;
}
:slotted(a[aria-current]) {
  border-color: #fff;
  background: #fff;
  color: var(--sign);
}
/* Three views have to fit next to the count. */
:slotted(a:nth-last-child(3)),
:slotted(a:nth-last-child(3) ~ a) {
  padding-inline: 12px;
}
:slotted(a:not(:last-child)) {
  border-inline-end: 0;
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}
:slotted(a:not(:first-child)) {
  border-start-start-radius: 0;
  border-end-start-radius: 0;
}
</style>
