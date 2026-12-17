// Builds and posts the Teams message announcing a release: the CHANGELOG-FR.md
// section of the released tag rendered as a user-facing Adaptive Card (Teams
// "Workflow" webhook format). No-op when TEAMS_WEBHOOK_URL is not configured.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { extractVersionSection } from '../src/server/utils/changelog.js'

export interface ReleaseCardInput {
  version: string
  section: string
  releaseUrl: string
}

interface CardElement {
  type: string
  text?: string
  weight?: string
  size?: string
  wrap?: boolean
  spacing?: string
}

const CATEGORY_STYLE: Record<string, string> = {
  Features: 'Fonctionnalités',
  Enhancements: 'Améliorations',
  'Bug Fixes': 'Corrections de bugs',
}

function sectionBody(section: string): CardElement[] {
  const body: CardElement[] = []
  for (const raw of section.split('\n')) {
    const line = raw.trimEnd()
    if (line.startsWith('## ') || line.trim() === '') continue
    if (line.startsWith('### ')) {
      const name = line.slice(4).trim()
      body.push({
        type: 'TextBlock',
        text: CATEGORY_STYLE[name] ?? name,
        weight: 'Bolder',
        size: 'Medium',
        spacing: 'Medium',
        wrap: true,
      })
      continue
    }
    if (line.startsWith('- ')) {
      body.push({ type: 'TextBlock', text: line.slice(2), wrap: true, spacing: 'Small' })
      continue
    }
    if (line.startsWith('  ')) {
      body.push({ type: 'TextBlock', text: line.trimStart(), wrap: true, spacing: 'Small' })
    }
  }
  return body
}

export function buildReleaseCard(input: ReleaseCardInput): Record<string, unknown> {
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            { type: 'TextBlock', text: `OpenFox ${input.version}`, weight: 'Bolder', size: 'Large', wrap: true },
            { type: 'TextBlock', text: 'Nouveautés de cette version :', wrap: true, spacing: 'Small' },
            ...sectionBody(input.section),
          ],
          actions: [{ type: 'Action.OpenUrl', title: 'Voir la release GitHub', url: input.releaseUrl }],
        },
      },
    ],
  }
}

export function versionFromTag(tag: string): string {
  return tag.replace(/^v/, '')
}

function readSection(version: string): string | null {
  const content = readFileSync('CHANGELOG-FR.md', 'utf-8')
  return extractVersionSection(content, version)
}

async function main(): Promise<void> {
  const webhook = process.env['TEAMS_WEBHOOK_URL']?.trim()
  if (!webhook) {
    console.log('[notify-teams] TEAMS_WEBHOOK_URL is not set — skipping the Teams notification')
    return
  }
  // RELEASE_TAG lets a manual dispatch name the tag; GITHUB_REF_NAME is the
  // fallback for the tag-triggered Publish workflow.
  const tag = process.env['RELEASE_TAG'] ?? process.env['GITHUB_REF_NAME'] ?? ''
  const repo = process.env['GITHUB_REPOSITORY'] ?? ''
  const version = versionFromTag(tag)
  const section = version ? readSection(version) : null
  if (!version || !section) {
    console.error(
      `[notify-teams] No CHANGELOG-FR.md section found for release "${tag}" — add ## ${version} to CHANGELOG-FR.md`,
    )
    process.exit(1)
  }
  const releaseUrl = `https://github.com/${repo}/releases/tag/${tag}`
  const card = buildReleaseCard({ version, section, releaseUrl })
  const res = await fetch(webhook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(card),
  })
  if (!res.ok) {
    console.error(`[notify-teams] Teams webhook returned ${res.status}: ${await res.text()}`)
    process.exit(1)
  }
  console.log(`[notify-teams] Posted OpenFox ${version} to Teams`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
