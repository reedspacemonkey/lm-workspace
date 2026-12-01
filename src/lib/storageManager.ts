/**
 * Storage Quota Governance & Eviction Immunity Engine
 * Protects local-first IndexedDB and cache assets from automatic browser eviction.
 */

export interface StorageHealthReport {
  usageBytes: number;
  quotaBytes: number;
  usageMb: number;
  quotaMb: number;
  percentUsed: number;
  isPersistent: boolean;
  supported: boolean;
}

/**
 * Checks whether persistent storage is granted or requests it from the browser.
 * Persistent storage guarantees the origin's IndexedDB is exempt from LRU eviction.
 */
export async function ensurePersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return false;
  }

  try {
    if (navigator.storage.persisted) {
      const isAlreadyPersisted = await navigator.storage.persisted();
      if (isAlreadyPersisted) {
        return true;
      }
    }

    if (navigator.storage.persist) {
      const granted = await navigator.storage.persist();
      return granted;
    }
  } catch (err) {
    console.warn('Storage persistence request failed:', err);
  }

  return false;
}

/**
 * Inspects live browser storage quota, disk usage, and eviction immunity status.
 */
export async function inspectStorageHealth(): Promise<StorageHealthReport> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      usageBytes: 0,
      quotaBytes: 0,
      usageMb: 0,
      quotaMb: 0,
      percentUsed: 0,
      isPersistent: false,
      supported: false,
    };
  }

  let isPersistent = false;
  let usage = 0;
  let quota = 0;

  try {
    if (navigator.storage.persisted) {
      isPersistent = await navigator.storage.persisted();
    }
  } catch (err) {
    console.warn('Error checking persistence status:', err);
  }

  try {
    if (navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate();
      usage = estimate.usage || 0;
      quota = estimate.quota || 0;
    }
  } catch (err) {
    console.warn('Error estimating storage quota:', err);
  }

  const usageMb = Math.round((usage / (1024 * 1024)) * 10) / 10;
  const quotaMb = Math.round((quota / (1024 * 1024)) * 10) / 10;
  const percentUsed = quota > 0 ? Math.round((usage / quota) * 1000) / 10 : 0;

  return {
    usageBytes: usage,
    quotaBytes: quota,
    usageMb,
    quotaMb,
    percentUsed,
    isPersistent,
    supported: true,
  };
}

/**
 * Explicit user-triggered action to request persistent storage with feedback.
 */
export async function requestEvictionImmunity(): Promise<{ granted: boolean; message: string }> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      granted: false,
      message: 'Storage Persistence API is not supported in this browser.',
    };
  }

  try {
    if (navigator.storage.persist) {
      const granted = await navigator.storage.persist();
      if (granted) {
        return {
          granted: true,
          message: 'Eviction Immunity granted! Your local IndexedDB storage is now permanently protected from automatic OS cleanup.',
        };
      } else {
        return {
          granted: false,
          message: 'The browser declined persistent storage for this origin (often granted automatically as user engagement increases).',
        };
      }
    }
  } catch (err: any) {
    return {
      granted: false,
      message: err.message || 'Failed to request persistent storage mode.',
    };
  }

  return {
    granted: false,
    message: 'Storage persist method is unavailable.',
  };
}
