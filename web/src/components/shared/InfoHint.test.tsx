// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InfoHint } from './InfoHint'

describe('InfoHint', () => {
  it('keeps the explanation hidden until the "i" is activated', async () => {
    render(<InfoHint hint="CHOICE — pick one option" label="How this works" />)

    expect(screen.queryByRole('dialog')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'How this works' }))

    expect(screen.getByRole('dialog').textContent).toContain('CHOICE — pick one option')
  })

  it('closes on Escape', async () => {
    render(<InfoHint hint="SCORE — ordered levels" label="How this works" />)

    const trigger = screen.getByRole('button', { name: 'How this works' })
    await userEvent.click(trigger)
    expect(screen.queryByRole('dialog')).not.toBeNull()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('toggles the same popover closed on a second click', async () => {
    render(<InfoHint hint="NOUL — yes or no" label="How this works" />)

    const trigger = screen.getByRole('button', { name: 'How this works' })
    await userEvent.click(trigger)
    expect(screen.queryByRole('dialog')).not.toBeNull()

    await userEvent.click(trigger)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('renders http(s) URLs inside hint text as clickable external links', async () => {
    render(<InfoHint hint="Open https://t.me/BotFather then run /newbot." label="Bot setup" />)

    await userEvent.click(screen.getByRole('button', { name: 'Bot setup' }))

    const link = screen.getByRole('link', { name: 'https://t.me/BotFather' }) as HTMLAnchorElement
    expect(link.href).toBe('https://t.me/BotFather')
    expect(link.target).toBe('_blank')
    expect(link.rel).toContain('noopener')
  })
})
