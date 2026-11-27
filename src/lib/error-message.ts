export function errorMessage(error: unknown, fallback = 'Please try again.') {
  return error instanceof Error ? error.message : fallback
}
