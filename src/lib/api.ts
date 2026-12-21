import type { IpcArgs, IpcChannel, IpcResult } from '@shared/ipc'
import { invoke } from '@/data/runtime'

export class DiamondError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'DiamondError'
  }
}

/** Calls the data code (in this browser) and unwraps the envelope; failures throw DiamondError. */
export async function call<C extends IpcChannel>(channel: C, ...args: IpcArgs<C>): Promise<IpcResult<C>> {
  const res = await invoke(channel, ...args)
  if (!res.ok) throw new DiamondError(res.error.code, res.error.message)
  return res.data
}

/** Opens a source page in a new tab (never with access to this one). */
export function openExternal(url: string): void {
  if (/^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener,noreferrer')
}
