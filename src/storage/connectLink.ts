// The link the command-line tool opens so you can let it use your account. The
// app reads it to find out where on this computer the tool is waiting.

/** 'https://your-app/connect#50123.some-key' */
export function connectLink(app: string, port: number, key: string): string {
  return `${app}/connect#${port}.${key}`
}

/** Where the tool is waiting, or null if this isn't one of its links. */
export function readConnectLink(link: string): string | null {
  const { pathname, hash } = new URL(link)
  // Strict on purpose. Your sign-in gets sent to this address, so it must never
  // be possible to write a link that points anywhere but this computer.
  const parts = /^#(\d{1,5})\.([\w-]+)$/.exec(hash)
  return pathname === '/connect' && parts ? `http://localhost:${parts[1]}/${parts[2]}` : null
}
