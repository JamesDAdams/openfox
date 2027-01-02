import { Router } from 'express'
import {
  isDesktopBrowserAvailable,
  registerDesktopBrowserBridge,
  stopDesktopBrowser,
  unregisterDesktopBrowserBridge,
} from '../desktop-browser.js'

function isLoopbackRemote(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false
  return remoteAddress === '127.0.0.1' || remoteAddress === '::1' || remoteAddress === '::ffff:127.0.0.1'
}

export function createDesktopBrowserRoutes(): Router {
  const router = Router()

  router.get('/status', (_req, res) => {
    res.json({ available: isDesktopBrowserAvailable() })
  })

  router.post('/register', (req, res) => {
    if (!isLoopbackRemote(req.socket.remoteAddress)) {
      res.status(403).json({ error: 'Only loopback clients can register a desktop browser bridge.' })
      return
    }
    const url = typeof req.body?.url === 'string' ? req.body.url : ''
    const token = typeof req.body?.token === 'string' ? req.body.token : ''
    const ok = registerDesktopBrowserBridge({ url, token })
    if (!ok) {
      res.status(400).json({ error: 'Invalid loopback bridge URL or token.' })
      return
    }
    res.json({ success: true })
  })

  router.delete('/register', (req, res) => {
    if (!isLoopbackRemote(req.socket.remoteAddress)) {
      res.status(403).json({ error: 'Forbidden' })
      return
    }
    const url = typeof req.body?.url === 'string' ? req.body.url : undefined
    unregisterDesktopBrowserBridge(url)
    res.json({ success: true })
  })

  router.post('/stop', async (_req, res) => {
    const result = await stopDesktopBrowser()
    res.status(result.ok ? 200 : 400).json(result)
  })

  return router
}
