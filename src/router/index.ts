import { createRouter, createWebHashHistory } from 'vue-router'
import { findPack, packs } from '@/packs'
import ListView from '@/views/ListView.vue'

const home = `/list/${packs[0]?.id}`

// Hash routing works on any static host and keeps invite secrets out of server logs.
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/list/:packId',
      name: 'list',
      component: ListView,
      props: true,
    },
    { path: '/:pathMatch(.*)*', redirect: home },
  ],
})

// Not `beforeEnter`: that doesn't run when only the pack ID changes.
router.beforeEach((to) => (to.name === 'list' && !findPack(String(to.params.packId)) ? home : true))

export default router
