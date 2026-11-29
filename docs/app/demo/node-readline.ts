// node:readline in the browser: `createInterface` over the demo's line stdin, which is all readerly's prompts use.
type Listener = (arg?: unknown) => void

interface LineInput {
  on: (event: string, listener: Listener) => unknown
  removeListener: (event: string, listener: Listener) => unknown
}

export function createInterface({ input }: { input: LineInput }) {
  const listeners = new Map<string, Set<Listener>>()
  const emit = (event: string, arg?: unknown) => {
    for (const listener of [...(listeners.get(event) ?? [])]) listener(arg)
  }
  let buffer = ''
  let closed = false
  const onData: Listener = (chunk) => {
    buffer += String(chunk)
    let newline = buffer.indexOf('\n')
    while (newline !== -1) {
      emit('line', buffer.slice(0, newline))
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf('\n')
    }
  }
  const rl = {
    on(event: string, listener: Listener) {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener))
      return rl
    },
    close() {
      if (closed) return
      closed = true
      input.removeListener('data', onData)
      input.removeListener('end', onEnd)
      emit('close')
    },
  }
  const onEnd: Listener = () => rl.close()
  input.on('data', onData)
  input.on('end', onEnd)
  return rl
}
