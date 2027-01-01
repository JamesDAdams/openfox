// @vitest-environment node
import { describe, it, expect } from 'vitest'
import config from '../tailwind.config'

/**
 * Plugins live outside this package (installed copies in the config dir), so
 * Tailwind's `content` globs never see their class names. A class only a plugin
 * uses must be safelisted here or the emitted CSS lacks it and the node renders
 * unstyled — that is exactly how the pipeline job modal lost its 16rem side
 * panel and its `min-w-[136px]` stage columns.
 */
describe('tailwind safelist', () => {
  const safelist = (config.safelist ?? []) as string[]

  it('keeps the classes only openfox-git-pipelines uses', () => {
    expect(safelist).toEqual(expect.arrayContaining(['w-64', 'min-w-[136px]', 'max-w-[220px]']))
  })

  it('still scans the core web sources', () => {
    const content = config.content as string[]
    expect(content.some((entry) => entry.includes('src'))).toBe(true)
  })
})
