<script lang="ts">
  import { ANY_LIST, lists, route, syncAddHistory, ui } from './app/app.svelte'
  import { live } from './app/live.svelte'
  import Shell from './components/Shell.svelte'
  import AddAnywhere from './components/AddAnywhere.svelte'
  import AddDialog from './components/AddDialog.svelte'
  import AssignDialog from './components/AssignDialog.svelte'
  import PhotoView from './components/PhotoView.svelte'
  import MoveDialog from './components/MoveDialog.svelte'
  import RowMenu from './components/RowMenu.svelte'
  import TaskDetail from './components/TaskDetail.svelte'
  import Intro from './components/Intro.svelte'
  import Shortcuts from './components/Shortcuts.svelte'
  import Ask from './components/Ask.svelte'
  import UndoToast from './components/UndoToast.svelte'
  import SignInPage from './components/SignInPage.svelte'
  import UpdateToast from './components/UpdateToast.svelte'
  import { signInRequired } from './account/account.svelte'

  // A viewer's list has no add dialog.
  const addable = live(() => ui.addFor, async (id) => (id ? await lists.canEdit(id) : false), false)

  // Not over an invite: that is what the link was opened for. Nor over a section of the options, which the introduction
  // itself opens; it goes on when that is left. About is where it is opened by hand.
  const introFits = $derived(
    route.current.page !== 'invite' &&
      route.current.page !== 'join' &&
      route.current.page !== 'reset' &&
      (route.current.page !== 'settings' || !route.current.section || route.current.section === 'about'),
  )

  // Read ui.addFor inside the effect so it re-runs whenever the dialog opens or closes.
  $effect(() => {
    ui.addFor
    syncAddHistory()
  })
</script>

{#if signInRequired()}
  <SignInPage />
{:else}
  <Shell />
  {#if ui.addFor === ANY_LIST}
    {@const close = () => (ui.addFor = null)}
    <AddAnywhere initial={ui.shared ?? { title: '', note: '' }} onadded={ui.shared ? close : undefined} onclose={close} />
  {:else if ui.addFor && addable.current}
    <AddDialog listId={ui.addFor} onclose={() => (ui.addFor = null)} />
  {/if}
  {#if route.current.taskId}
    <!-- A fresh component per task, so half-typed subtasks don't carry over to the next task. -->
    {#key route.current.taskId}
      <TaskDetail taskId={route.current.taskId} />
    {/key}
  {/if}
  {#if ui.assign}<AssignDialog {...ui.assign} onclose={() => (ui.assign = null)} />{/if}
  {#if ui.move}
    <MoveDialog taskIds={[ui.move.id]} from={ui.move.listId} onclose={() => (ui.move = null)} onmoved={() => (ui.move = null)} />
  {/if}
  {#if ui.rowMenu}<RowMenu {...ui.rowMenu} />{/if}
  {#if ui.photo}<PhotoView photo={ui.photo} onclose={() => (ui.photo = null)} />{/if}
  <Shortcuts />
  {#if ui.intro !== null && introFits}<Intro at={ui.intro} />{/if}
{/if}
<!-- Last, so its dialog opens on top of the task details. -->
<Ask />
<UndoToast />
<UpdateToast />
