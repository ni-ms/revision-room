import { expect, it } from 'vitest'
import { errorMessage } from '@/lib/error-message'

it('preserves error details and uses the appropriate fallback for unknown failures', () => {
  expect(errorMessage(new Error('offline'))).toBe('offline')
  expect(errorMessage(null)).toBe('Please try again.')
  expect(errorMessage('offline', 'Upload failed')).toBe('Upload failed')
})
