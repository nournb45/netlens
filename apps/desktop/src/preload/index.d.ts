import type { NetLensApi } from '@shared/ipc-contract'

declare global {
  interface Window {
    api: NetLensApi
  }
}
