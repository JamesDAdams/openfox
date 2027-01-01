import { createContext } from 'react'

// Nested modals all listen for Escape on document; only the innermost open one
// may react, otherwise a single Escape closes the whole stack (e.g. a picker
// and the folder browser opened from it). Depth comes from React nesting, so it
// does not depend on portal/DOM order.
export const openModalDepths: Array<{ depth: number; id: symbol }> = []
export const ModalDepthContext = createContext(0)

function isTopmost(id: symbol, depth: number): boolean {
  return !openModalDepths.some((m) => m.depth > depth || (m.depth === depth && m.id !== id))
}

/** Register an open modal layer; the returned handle answers "may I react to Escape?". */
export function enterModalLayer(depth: number) {
  const self = { depth, id: Symbol('modal') }
  openModalDepths.push(self)
  return {
    isTopmost: () => isTopmost(self.id, depth),
    exit: () => {
      const index = openModalDepths.indexOf(self)
      if (index !== -1) openModalDepths.splice(index, 1)
    },
  }
}
