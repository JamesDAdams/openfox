// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PropertyLabel } from './PropertyLabel'
import { useLocaleStore } from '../../../stores/locale'
import { t } from '@shared/i18n/index.js'

describe('PropertyLabel', () => {
  afterEach(cleanup)

  it('shows the hint on hover of the info icon', () => {
    render(<PropertyLabel label="Timeout (ms)" hint="Maximum run time in milliseconds." />)
    const icon = screen.getByRole('button', { name: 'About Timeout (ms)' })
    expect(icon.closest('span')!.parentElement?.tagName).toBe('LABEL')

    fireEvent.mouseEnter(icon.closest('span')!)
    expect(screen.getByRole('tooltip').textContent).toBe('Maximum run time in milliseconds.')

    fireEvent.mouseLeave(icon.closest('span')!)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('shows the hint on keyboard focus and hides it on blur', () => {
    render(<PropertyLabel label="Script" hint="A stored script to run." />)
    const icon = screen.getByRole('button', { name: 'About Script' })

    fireEvent.focus(icon)
    expect(screen.getByRole('tooltip').textContent).toBe('A stored script to run.')

    fireEvent.blur(icon)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('translates the hint with the active OpenFox locale', () => {
    useLocaleStore.getState().applyLocale('fr')
    try {
      render(
        <PropertyLabel
          label={t({ en: 'Timeout (ms)', fr: 'Délai (ms)' })}
          hint={t({
            en: 'Maximum run time in milliseconds.',
            fr: 'Durée d’exécution maximale en millisecondes.',
          })}
        />,
      )
      const icon = screen.getByRole('button', { name: 'À propos de Délai (ms)' })
      fireEvent.focus(icon)
      expect(screen.getByRole('tooltip').textContent).toBe('Durée d’exécution maximale en millisecondes.')
    } finally {
      useLocaleStore.getState().applyLocale('en')
    }
  })
})
