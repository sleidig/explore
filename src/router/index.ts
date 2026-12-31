import { createRouter, createWebHashHistory } from 'vue-router'
import { useSpacesStore } from '@/stores/spaces'
import ImportView from '@/views/ImportView.vue'
import ListView from '@/views/ListView.vue'
import OverviewView from '@/views/OverviewView.vue'
import StartView from '@/views/StartView.vue'

// Hash routing works on any static host and keeps invite secrets out of server logs.
const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior: (_to, _from, savedPosition) => savedPosition ?? { top: 0 },
  routes: [
    {
      path: '/',
      name: 'start',
      component: StartView,
      beforeEnter: () => {
        const spaces = useSpacesStore()
        const spaceId = spaces.lastOpened()
        if (spaceId) return { name: 'list', params: { spaceId }, replace: true }
        // Without any list, StartView creates the first one.
        return spaces.all.length ? { name: 'overview', replace: true } : true
      },
    },
    { path: '/lists', name: 'overview', component: OverviewView },
    // Invite links lead here, with the list in the query.
    { path: '/join', name: 'join', component: ImportView },
    { path: '/space/:spaceId/:packId?', name: 'list', component: ListView, props: true },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// Not `beforeEnter`: that doesn't run when only the space ID changes.
router.beforeEach((to) => {
  if (to.name !== 'list' || useSpacesStore().has(String(to.params.spaceId))) return true
  return { name: 'overview', replace: true }
})

export default router
