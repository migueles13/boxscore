/** Errors with a stable code that crosses the IPC bridge. */
export class IpcInputError extends Error {
  readonly code = 'bad_input'
}

export class NotFoundError extends Error {
  readonly code = 'not_found'
}
