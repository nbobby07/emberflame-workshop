import type { WorkshopApi } from '@workshop/shared'

declare global {
  interface Window { workshop: WorkshopApi }
}

export {}
