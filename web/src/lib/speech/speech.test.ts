import { describe, expect, it } from 'vitest'
import { insertTranscript } from './speech'
import { MODEL_BY_LANG, MODELS, langForModel } from './models'

describe('speech helpers', () => {
  it('inserts the transcript at the cursor, padding spaces around words', () => {
    expect(insertTranscript('bonjour', 'le monde', 7)).toEqual({ text: 'bonjour le monde', cursor: 16 })
    expect(insertTranscript('bonjour', 'le monde', 0)).toEqual({ text: 'le monde bonjour', cursor: 9 })
    expect(insertTranscript('', 'le monde', 0)).toEqual({ text: 'le monde', cursor: 8 })
  })
})

describe('language → model mapping', () => {
  it('maps every detected language to a model that ships it', () => {
    for (const [lang, model] of Object.entries(MODEL_BY_LANG)) {
      expect(MODELS[model], `${lang} → ${model}`).toBeDefined()
    }
  })

  it('covers the main languages', () => {
    expect(MODEL_BY_LANG['fr']).toBe('fr-de')
    expect(MODEL_BY_LANG['en']).toBe('en-ru-uk')
    expect(MODEL_BY_LANG['ja']).toBe('ja')
  })

  it('resolves a detected language to the model own code', () => {
    expect(langForModel('fr-de', 'fr')).toBe('fr')
    expect(langForModel('en-ru-uk', 'en')).toBe('en')
    expect(langForModel('gu-bn-pa-si-or-as', 'bn')).toBe('bn')
  })
})
