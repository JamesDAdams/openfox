/** Fired when the header brand is clicked in split view: open the project picker. */
export const OPEN_NEW_SESSION_EVENT = 'open-new-session-modal'

export function openNewSessionModal() {
  window.dispatchEvent(new CustomEvent(OPEN_NEW_SESSION_EVENT))
}
