import { createRouter, createWebHashHistory, type RouteLocationNormalized } from 'vue-router'
import { useSpacesStore } from '@/stores/spaces'
import ChangesView from '@/views/ChangesView.vue'
import ImportView from '@/views/ImportView.vue'
import ListView from '@/views/ListView.vue'
import OverviewView from '@/views/OverviewView.vue'
import SpaceView from '@/views/SpaceView.vue'
import StartView from '@/views/StartView.vue'
import SubjectView from '@/views/SubjectView.vue'

// Part of the address, so that the back button, a reload and changing the pack keep or undo the choice.
function listProps({ params, query }: RouteLocationNormalized) {
  return { ...params, view: query.view === 'map' ? 'map' : 'list' }
}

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
    {
      path: '/space/:spaceId',
      component: SpaceView,
      props: true,
      children: [
        { path: ':packId?', name: 'list', component: ListView, props: listProps },
        {
          path: ':packId/about/:subject',
          name: 'about',
          component: SubjectView,
          props: true,
        },
        // Comes before a pack with the same ID, so no pack may be called "changes".
        { path: 'changes', name: 'changes', component: ChangesView, props: true },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// Not `beforeEnter`: that doesn't run when only the space ID changes.
router.beforeEach((to) => {
  const { spaceId } = to.params
  if (spaceId === undefined || useSpacesStore().has(String(spaceId))) return true
  return { name: 'overview', replace: true }
})

export default router
