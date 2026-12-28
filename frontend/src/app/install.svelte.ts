// "Install app": Chrome fires beforeinstallprompt once the app is installable; we keep the event for the Options button.
// Import this module as early as possible (start.ts), the event can fire before the Options page exists.
type InstallEvent = Event & { prompt: () => Promise<unknown> }

export const install = $state<{ event: InstallEvent | null }>({ event: null })

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  install.event = e as InstallEvent
})
window.addEventListener('appinstalled', () => (install.event = null))

export const standalone = () => matchMedia('(display-mode: standalone)').matches

export async function promptInstall(): Promise<void> {
  await install.event?.prompt()
  install.event = null // the event can be used once
}
