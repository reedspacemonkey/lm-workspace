import React, { useEffect, useRef, useState } from 'react';
import {
  inspectStorageHealth,
  requestEvictionImmunity,
  StorageHealthReport,
} from '@/lib/storageManager';
import { Button } from '@/components/ui/button';
import { ShieldCheck, ShieldAlert, HardDrive, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

export const StorageHealthMonitor: React.FC = () => {
  const [report, setReport] = useState<StorageHealthReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchHealth = async () => {
    setIsLoading(true);
    try {
      const data = await inspectStorageHealth();
      if (isMountedRef.current) {
        setReport(data);
      }
    } catch (e) {
      console.warn('Failed to inspect storage health', e);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  const handleRequestImmunity = async () => {
    setIsRequesting(true);
    try {
      const res = await requestEvictionImmunity();
      if (!isMountedRef.current) return;
      if (res.granted) {
        toast.success(res.message);
      } else {
        toast.info(res.message);
      }
      await fetchHealth();
    } finally {
      if (isMountedRef.current) {
        setIsRequesting(false);
      }
    }
  };

  if (!report || !report.supported) {
    return (
      <div className="p-3.5 rounded-xl border border-border/50 bg-muted/20 text-xs text-muted-foreground">
        Storage Quota API is not accessible in this environment.
      </div>
    );
  }

  const formatStorageSize = (mb: number) => {
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(2)} GB`;
    }
    return `${mb.toFixed(1)} MB`;
  };

  return (
    <div className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3 font-sans">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-primary" />
          <span className="text-xs font-semibold text-foreground tracking-tight">
            Local Storage Quota & Eviction Immunity
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
          onClick={fetchHealth}
          disabled={isLoading}
          title="Refresh storage quota"
          aria-label="Refresh storage quota"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {/* Persistence Immunity Status Banner */}
      <div
        className={`flex items-start gap-3 p-3 rounded-lg border text-xs leading-relaxed ${
          report.isPersistent
            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400'
            : 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-400'
        }`}
      >
        {report.isPersistent ? (
          <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
        ) : (
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
        )}
        <div className="flex-1 space-y-1">
          <div className="font-semibold text-foreground flex items-center justify-between">
            <span>
              {report.isPersistent
                ? 'Eviction Immunity Active (Persistent Storage)'
                : 'Best-Effort Storage Mode'}
            </span>
            {!report.isPersistent && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 text-[11px] px-2 bg-background/80 hover:bg-background border-amber-500/40 text-foreground"
                onClick={handleRequestImmunity}
                disabled={isRequesting}
              >
                {isRequesting ? 'Requesting...' : 'Secure Immunity'}
              </Button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {report.isPersistent
              ? 'The browser has granted persistence immunity. Your IndexedDB sessions, Git trees, and vector indices will not be cleared by automatic OS cleanup.'
              : 'Storage is currently subject to browser cleanup if OS disk space runs low. Click "Secure Immunity" to prevent eviction.'}
          </p>
        </div>
      </div>

      {/* Usage Meter */}
      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between text-xs font-mono">
          <span className="text-muted-foreground">Disk Utilization</span>
          <span className="font-medium text-foreground">
            {formatStorageSize(report.usageMb)} / {formatStorageSize(report.quotaMb)}{' '}
            <span className="text-muted-foreground/70">({report.percentUsed}%)</span>
          </span>
        </div>

        {/* Meter bar */}
        <div className="h-2 w-full bg-muted/50 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              report.percentUsed > 85
                ? 'bg-rose-500'
                : report.percentUsed > 60
                ? 'bg-amber-500'
                : 'bg-primary'
            }`}
            style={{ width: `${Math.min(Math.max(report.percentUsed, 1), 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
};
