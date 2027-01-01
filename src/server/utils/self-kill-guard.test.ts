import { describe, expect, it } from 'vitest'
import { currentServerPort, detectSelfKillCommand, DEFAULT_OPENFOX_PORT } from './self-kill-guard.js'

describe('detectSelfKillCommand', () => {
  const port = 10_369

  it('blocks killing the process listening on the OpenFox port', () => {
    expect(detectSelfKillCommand(`kill $(lsof -ti:${port})`, { port })).toEqual({ target: `port ${port}` })
    expect(detectSelfKillCommand(`lsof -ti:${port} | xargs kill -9`, { port })).toEqual({ target: `port ${port}` })
    expect(detectSelfKillCommand(`fuser -k ${port}/tcp`, { port })).toEqual({ target: `port ${port}` })
    expect(detectSelfKillCommand(`kill -9 $(lsof -t -i:${port})`, { port })).toEqual({ target: `port ${port}` })
  })

  it('blocks killing all processes', () => {
    expect(detectSelfKillCommand('kill -9 -1', { port })?.target).toContain('kill -1')
  })

  it('blocks pkill targeting openfox or node', () => {
    expect(detectSelfKillCommand('pkill -f openfox', { port })?.target).toContain('openfox')
    expect(detectSelfKillCommand('killall node', { port })?.target).toContain('openfox')
  })

  it('blocks killing the server pid directly', () => {
    expect(detectSelfKillCommand('kill -9 4242', { port, pid: 4242 })?.target).toContain('4242')
    expect(detectSelfKillCommand('kill $PPID', { port, pid: 4242 })?.target).toContain('parent process')
  })

  it('allows killing processes on any other port', () => {
    expect(detectSelfKillCommand('kill $(lsof -ti:5173)', { port })).toBeNull()
    expect(detectSelfKillCommand('kill $(lsof -ti:3000) | xargs kill', { port })).toBeNull()
    expect(detectSelfKillCommand('fuser -k 3000/tcp', { port })).toBeNull()
    expect(detectSelfKillCommand('lsof -ti:8080 | xargs kill -9', { port })).toBeNull()
    expect(detectSelfKillCommand('pkill -f vite', { port })).toBeNull()
    expect(detectSelfKillCommand('npx kill-port 4200', { port })).toBeNull()
  })

  it('allows unrelated commands', () => {
    expect(detectSelfKillCommand('npm run build', { port })).toBeNull()
    expect(detectSelfKillCommand('echo "lsof -ti:10369"', { port })).toBeNull()
    expect(detectSelfKillCommand('', { port })).toBeNull()
  })

  it('does not block grep of the port when there is no kill verb', () => {
    expect(detectSelfKillCommand(`netstat -tulpn | grep ${port}`, { port })).toBeNull()
  })
})

describe('currentServerPort', () => {
  it('falls back to the OpenFox default port', () => {
    expect(currentServerPort()).toBe(DEFAULT_OPENFOX_PORT)
  })
})
