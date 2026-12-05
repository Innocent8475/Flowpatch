import { createRouter, createWebHashHistory } from 'vue-router'
import CompareRuns from './views/CompareRuns.vue'
import Dashboard from './views/Dashboard.vue'
import Workspaces from './views/Workspaces.vue'
import SourceView from './views/SourceView.vue'
import Builder from './views/Builder.vue'
import RunView from './views/RunView.vue'
import Workspace from './views/Workspace.vue'
import Workflows from './views/Workflows.vue'
import Runs from './views/Runs.vue'
import Templates from './views/Templates.vue'
import Settings from './views/Settings.vue'

/**
 * Views are bundled with the app on purpose: a screen can never be left blank because its
 * own chunk failed to download. Heavy code (Excel, processing) still loads on demand in workers.
 */
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Dashboard },
    { path: '/workspaces', component: Workspaces },
    { path: '/workspaces/:wid/sources/:sid', component: SourceView, props: true },
    { path: '/workspaces/:wid/workflows/:fid', component: Builder, props: true },
    { path: '/workspaces/:wid/compare/:older/:newer', component: CompareRuns, props: true },
    { path: '/workspaces/:wid/runs/:rid', component: RunView, props: true },
    { path: '/workspaces/:wid/:tab(overview|sources|workflows|runs|exports|settings)?', component: Workspace, props: true },
    { path: '/workflows', component: Workflows },
    { path: '/runs', component: Runs },
    { path: '/templates', component: Templates },
    { path: '/settings', component: Settings },
    { path: '/:any(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})
