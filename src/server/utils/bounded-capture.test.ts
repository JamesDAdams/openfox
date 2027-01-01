import { describe, expect, it } from 'vitest'
import { BoundedTextCapture, ProgressBudget } from './bounded-capture.js'

describe('BoundedTextCapture', () => {
  it('keeps everything while under the cap', () => {
    const capture = new BoundedTextCapture(64)
    capture.append('hello ')
    capture.append('world')

    expect(capture.truncated).toBe(false)
    expect(capture.toString()).toBe('hello world')
  })

  it('keeps head and tail and reports the dropped bytes', () => {
    const capture = new BoundedTextCapture(100)
    for (let i = 0; i < 100; i++) capture.append('0123456789')

    expect(capture.truncated).toBe(true)
    const text = capture.toString()
    expect(text.startsWith('0123456789')).toBe(true)
    expect(text.endsWith('0123456789')).toBe(true)
    expect(text).toContain('bytes of output omitted')
    expect(text.length).toBeLessThan(300)
    expect(capture.droppedByteCount).toBeGreaterThan(500)
  })

  it('caps memory for a huge single chunk', () => {
    const capture = new BoundedTextCapture(1000)
    capture.append('x'.repeat(10_000_000))

    expect(capture.truncated).toBe(true)
    expect(capture.toString().length).toBeLessThan(1_100)
  })

  it('caps memory across a gigabyte-scale stream', () => {
    const capture = new BoundedTextCapture(64 * 1024)
    const chunk = 'a'.repeat(64 * 1024)
    for (let i = 0; i < 2000; i++) capture.append(chunk)

    expect(capture.truncated).toBe(true)
    expect(capture.toString().length).toBeLessThan(80_000)
    expect(capture.droppedByteCount).toBeGreaterThan(100_000_000)
  })
})

describe('ProgressBudget', () => {
  it('forwards text while under budget', () => {
    const budget = new ProgressBudget(10)
    expect(budget.take('12345')).toBe('12345')
    expect(budget.take('67890')).toBe('67890')
  })

  it('emits one notice then stops forwarding', () => {
    const budget = new ProgressBudget(10)
    budget.take('1234567890')

    const notice = budget.take('overflowing text')
    expect(notice).toContain('output truncated')
    expect(budget.take('more')).toBeNull()
    expect(budget.take('more')).toBeNull()
  })
})
