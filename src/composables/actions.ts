import { useRouter } from 'vue-router'
import { useApp } from '../stores/app'
import { templates, templateSteps } from '../templates'
import type { DataSource, Workflow, Workspace } from '../types'
import { download } from '../utils'
import { attempt, confirmAction, prompt, toast } from './ui'

/** User flows shared by several screens (menus, cards, buttons). */
export function useActions() {
  const app = useApp()
  const router = useRouter()

  async function newWorkspace(then?: (w: Workspace) => unknown) {
    const v = await prompt('New workspace', [
      { key: 'name', label: 'Name', required: true },
      { key: 'description', label: 'Description' },
    ], 'Create')
    if (!v) return
    await attempt(async () => {
      const w = await app.createWorkspace(v.name!, v.description)
      if (then) await then(w)
      else await router.push(`/workspaces/${w.id}`)
    })
  }

  async function newWorkflow(workspaceId?: string, templateId?: string): Promise<void> {
    const open = app.workspaces.filter(w => !w.archived)
    if (!workspaceId && !open.length) return newWorkspace(w => newWorkflow(w.id, templateId))
    const template = templates.find(t => t.id === templateId)
    const v = await prompt('New workflow', [
      ...(workspaceId ? [] : [{ key: 'workspace', label: 'Workspace', value: open[0]!.id, options: open.map(w => ({ value: w.id, label: w.name })) }]),
      { key: 'name', label: 'Name', required: true, value: template?.name ?? '' },
      { key: 'template', label: 'Start from', value: templateId ?? '', options: [{ value: '', label: 'Blank workflow' }, ...templates.map(t => ({ value: t.id, label: t.name }))] },
      { key: 'description', label: 'Description' },
    ], 'Create')
    if (!v) return
    await attempt(async () => {
      const wid = workspaceId ?? v.workspace!
      const chosen = templates.find(t => t.id === v.template)
      const f = await app.createWorkflow(wid, v.name!, chosen ? templateSteps(chosen) : [], v.description)
      await router.push(`/workspaces/${wid}/workflows/${f.id}`)
    })
  }

  async function editWorkspace(w: Workspace) {
    const v = await prompt('Edit workspace', [
      { key: 'name', label: 'Name', value: w.name, required: true },
      { key: 'description', label: 'Description', value: w.description },
    ])
    if (v) await attempt(() => app.updateWorkspace({ ...w, name: v.name!, description: v.description! }))
  }

  async function deleteWorkspace(w: Workspace) {
    if (!(await confirmAction('Delete workspace?', `“${w.name}” and all its files, workflows, runs and exports will be removed from this browser.`, 'Delete', true))) return
    await attempt(async () => {
      await app.deleteWorkspace(w.id)
      toast('Workspace deleted')
    })
  }

  const workspaceMenu = (w: Workspace) => [
    { label: 'Rename / describe', run: () => editWorkspace(w) },
    { label: 'Duplicate', run: () => attempt(async () => { await app.duplicateWorkspace(w.id); toast('Workspace duplicated') }) },
    { label: w.archived ? 'Unarchive' : 'Archive', run: () => attempt(() => app.updateWorkspace({ ...w, archived: !w.archived })) },
    { label: 'Delete', danger: true, run: () => deleteWorkspace(w) },
  ]

  const sourceMenu = (s: DataSource, onReplace: () => void) => [
    { label: 'Preview', run: () => router.push(`/workspaces/${s.workspaceId}/sources/${s.id}`) },
    { label: 'Rename', run: async () => {
      const v = await prompt('Rename source', [{ key: 'name', label: 'Name', value: s.name, required: true }])
      if (v) await attempt(() => app.updateSource({ ...s, name: v.name! }))
    } },
    { label: 'Replace file', run: onReplace },
    { label: 'Duplicate', run: () => attempt(() => app.duplicateSource(s.id)) },
    { label: 'Download original', run: () => attempt(async () => {
      const blob = await app.getFile(s.id)
      if (!blob) throw new Error('The original file is no longer stored.')
      download(blob, s.originalName)
    }) },
    { label: 'Remove', danger: true, run: async () => {
      if (await confirmAction('Remove source?', `Workflows that use “${s.name}” will need another input.`, 'Remove'))
        await attempt(() => app.removeSource(s.id))
    } },
  ]

  const workflowMenu = (f: Workflow) => [
    { label: 'Rename / describe', run: async () => {
      const v = await prompt('Edit workflow', [
        { key: 'name', label: 'Name', value: f.name, required: true },
        { key: 'description', label: 'Description', value: f.description },
      ])
      if (v) await attempt(() => app.updateWorkflow({ ...f, name: v.name!, description: v.description! }))
    } },
    { label: 'Duplicate', run: () => attempt(() => app.duplicateWorkflow(f.id)) },
    { label: 'Delete', danger: true, run: async () => {
      if (await confirmAction('Delete workflow?', 'Its past runs are kept.')) await attempt(() => app.removeWorkflow(f.id))
    } },
  ]

  async function loadSample() {
    await attempt(async () => {
      const { workspace, workflow } = await app.loadSample()
      await router.push(`/workspaces/${workspace.id}/workflows/${workflow.id}`)
      toast('Sample loaded. Press Run.')
    })
  }

  return { newWorkspace, newWorkflow, deleteWorkspace, workspaceMenu, sourceMenu, workflowMenu, loadSample }
}
