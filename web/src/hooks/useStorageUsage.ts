import { useResource } from './useResource'
import { storageUsageResource } from '../lib/resources'

/**
 * Disk usage of the OpenFox data directory with implicit loadership via the
 * shared resource cache. Mounting any consumer loads it once.
 */
export function useStorageUsage() {
  const { data, loading, error, refresh } = useResource(storageUsageResource)
  return {
    usage: data,
    loading,
    error,
    refresh,
  }
}
