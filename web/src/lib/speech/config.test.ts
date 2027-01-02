import { describe, expect, it } from 'vitest'
import {
  isPreferredMicConnected,
  keyboardEventToAccelerator,
  parseDevicePriorityList,
  parseShortcutsList,
  pickPreferredMicDeviceId,
  resolveSpeechModelInfo,
} from './config'

describe('speech config helpers', () => {
  it('resolves auto vs forced language and model', () => {
    expect(resolveSpeechModelInfo('auto', 'fr')).toEqual({ mode: 'auto', language: 'fr', model: 'fr-de' })
    expect(resolveSpeechModelInfo('fr', 'en')).toEqual({ mode: 'forced', language: 'fr', model: 'fr-de' })
    expect(resolveSpeechModelInfo('ja', 'en')).toEqual({ mode: 'forced', language: 'ja', model: 'ja' })
    expect(resolveSpeechModelInfo(undefined, 'unknown')).toEqual({ mode: 'auto', language: 'en', model: 'en-ru-uk' })
  })

  it('parses and deduplicates device priority lists', () => {
    const raw = JSON.stringify([
      { deviceId: 'usb-1', label: 'Shure MV7' },
      { deviceId: 'usb-1', label: 'Duplicate' },
      { deviceId: 'mac-1', label: 'MacBook Pro Mic' },
      { bad: true },
    ])
    expect(parseDevicePriorityList(raw)).toEqual([
      { deviceId: 'usb-1', label: 'Shure MV7' },
      { deviceId: 'mac-1', label: 'MacBook Pro Mic' },
    ])
    expect(parseDevicePriorityList('not json')).toEqual([])
  })

  it('picks the highest-priority connected microphone and falls back when unplugged', () => {
    const priority = [
      { deviceId: 'usb-1', label: 'Shure MV7' },
      { deviceId: 'mac-1', label: 'MacBook Pro Mic' },
    ]
    const onlyMac = [{ deviceId: 'mac-1', label: 'MacBook Pro Mic', kind: 'audioinput' }]
    expect(pickPreferredMicDeviceId(priority, onlyMac)).toBe('mac-1')
    expect(isPreferredMicConnected(priority[0]!, onlyMac)).toBe(false)
    expect(isPreferredMicConnected(priority[1]!, onlyMac)).toBe(true)

    const both = [
      { deviceId: 'mac-1', label: 'MacBook Pro Mic', kind: 'audioinput' },
      { deviceId: 'usb-reconnected', label: 'Shure MV7', kind: 'audioinput' },
    ]
    expect(pickPreferredMicDeviceId(priority, both)).toBe('usb-reconnected')
    expect(isPreferredMicConnected(priority[0]!, both)).toBe(true)
  })

  it('parses shortcuts and converts keyboard events to Electron accelerators', () => {
    expect(parseShortcutsList(undefined)).toEqual(['CommandOrControl+Shift+Space'])
    expect(parseShortcutsList(JSON.stringify(['Alt+Space', 'Alt+Space', 'F8']))).toEqual(['Alt+Space', 'F8'])
    expect(keyboardEventToAccelerator({ key: ' ', metaKey: true, ctrlKey: false, altKey: false, shiftKey: true })).toBe(
      'CommandOrControl+Shift+Space',
    )
    expect(
      keyboardEventToAccelerator({
        key: 'é',
        code: 'Digit2',
        metaKey: false,
        ctrlKey: false,
        altKey: true,
        shiftKey: false,
      }),
    ).toBe('Alt+2')
    expect(
      keyboardEventToAccelerator({
        key: '§',
        code: 'IntlBackslash',
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
      }),
    ).toBeNull()
    expect(
      keyboardEventToAccelerator({ key: 'Shift', metaKey: false, ctrlKey: false, altKey: false, shiftKey: true }),
    ).toBeNull()
  })
})
