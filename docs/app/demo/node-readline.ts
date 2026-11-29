// `createInterface` for the browser demo: splits the demo's stdin into `line` events, the only part src/prompt.ts uses.
type Listener = (...args: unknown[]) => void

interface Input {
  on(event: string, listener: Listener): unknown
  removeListener(event: string, listener: Listener): unknown
}

export function createInterface({ input }: { input: Input }) {
  const listeners: Record<string, Listener[]> = {}
  const emit = (event: string, ...args: unknown[]) => listeners[event]?.slice().forEach(listener => listener(...args))
  let buffer = ''
  let closed = false
  const onData: Listener = (chunk) => {
    buffer += String(chunk)
    let end = buffer.indexOf('\n')
    while (end >= 0) {
      emit('line', buffer.slice(0, end).replace(/\r$/, ''))
      buffer = buffer.slice(end + 1)
      end = buffer.indexOf('\n')
    }
  }
  const onEnd: Listener = () => {
    if (buffer) emit('line', buffer)
    buffer = ''
    rl.close()
  }
  input.on('data', onData)
  input.on('end', onEnd)
  const rl = {
    on(event: string, listener: Listener) {
      (listeners[event] ??= []).push(listener)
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
  return rl
}
