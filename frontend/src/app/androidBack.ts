// Android's back button in the app: close the open dropdown, else the open dialog, else go back in the app's history, else leave the app.
import { App } from '@capacitor/app'

export function handleBackButton(): void {
  void App.addListener('backButton', ({ canGoBack }) => {
    const list = CSS.supports('selector(:open)') && document.querySelector<HTMLSelectElement>('select:open')
    if (list) {
      // There is no call that closes it: as a plain select for a moment, it has no list of ours to show.
      list.style.appearance = 'none'
      void list.offsetWidth
      list.style.appearance = ''
      return
    }
    const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]:not([data-closing])')
    const top = dialogs[dialogs.length - 1]
    // Like Escape: a dialog with something unsaved refuses and asks; else its component calls onclose.
    if (top) top.dispatchEvent(new Event('cancel', { cancelable: true })) && top.close()
    else if (canGoBack) history.back()
    else void App.exitApp()
  })
}
