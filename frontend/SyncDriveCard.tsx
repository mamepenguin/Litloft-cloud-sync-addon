"use client";

import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Cloud,
  RefreshCw,
  XCircle,
  CheckCircle,
  AlertTriangle,
  FileText,
  Loader2,
  Ban,
} from "lucide-react";
import { formatFileSize } from "@/lib/format";
import type { SyncDriveStatus, SyncProgress } from "./api";
import { startSync, cancelSync, fetchSyncLog } from "./api";

interface SyncDriveCardProps {
  drive: SyncDriveStatus;
  progress: SyncProgress | null;
  onSyncStarted: () => void;
}

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins < 60) return `${mins}m${secs > 0 ? `${secs}s` : ""}`;
  const hours = Math.floor(mins / 60);
  const remainMins = mins % 60;
  return `${hours}h${remainMins > 0 ? `${remainMins}m` : ""}`;
}

function formatEta(seconds: number): string {
  if (seconds <= 0) return "--";
  return formatElapsed(seconds);
}

function formatSpeed(bytesPerSec: number): string {
  return `${formatFileSize(bytesPerSec)}/s`;
}

type Translate = ReturnType<typeof useTranslations>;

// Kinds the card words itself. A kind it does not know falls back to the
// backend's message.
function remedyKeys(kind: string | undefined) {
  switch (kind) {
    case "source_empty":
      return { title: "sourceEmptyTitle", body: "sourceEmptyInstructions" } as const;
    case "delete_limit":
      return { title: "deleteLimitTitle", body: "deleteLimitInstructions" } as const;
    default:
      return null;
  }
}

function formatRelativeTime(t: Translate, locale: string, isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMs / 3600000);
  const diffDay = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return t("justNow");
  if (diffMin < 60) return t("minutesAgo", { count: diffMin });
  if (diffHour < 24) return t("hoursAgo", { count: diffHour });
  if (diffDay < 7) return t("daysAgo", { count: diffDay });

  // Past a week, an absolute date, with the year only when it is not this one.
  // Ordering is the locale's to decide: `${m}/${d}` is read month-first in en
  // and day-first in much of Europe, with nothing to say which was meant.
  return new Intl.DateTimeFormat(locale, {
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    month: "numeric",
    day: "numeric",
  }).format(date);
}

function ProgressBar({ percent }: { percent: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-primary">
      <div
        className="h-full w-full origin-left bg-accent-cta transition-transform duration-300"
        style={{ transform: `scaleX(${Math.min(percent, 100) / 100})` }}
      />
    </div>
  );
}

export default function SyncDriveCard({
  drive,
  progress,
  onSyncStarted,
}: SyncDriveCardProps) {
  const t = useTranslations("cloudSync");
  const locale = useLocale();
  const [actionLoading, setActionLoading] = useState(false);
  const [logContent, setLogContent] = useState<string | null>(null);
  const [logLoading, setLogLoading] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  const activeProgress = progress ?? drive.progress;
  const effectiveStatus = drive.status;
  const remedy = remedyKeys(drive.error_kind);

  const handleStart = useCallback(async () => {
    setActionLoading(true);
    try {
      await startSync(drive.drive, drive.path);
      onSyncStarted();
    } catch {
      // Error will surface through WebSocket or next status fetch
    } finally {
      setActionLoading(false);
    }
  }, [drive.drive, drive.path, onSyncStarted]);

  const handleCancel = useCallback(async () => {
    setActionLoading(true);
    try {
      await cancelSync(drive.drive, drive.path);
    } catch {
      // Ignore cancel errors
    } finally {
      setActionLoading(false);
    }
  }, [drive.drive, drive.path]);

  const handleToggleLog = useCallback(async () => {
    if (logOpen) {
      setLogOpen(false);
      return;
    }
    setLogLoading(true);
    try {
      const log = await fetchSyncLog(drive.drive, drive.path);
      setLogContent(log);
      setLogOpen(true);
    } catch {
      setLogContent(t("logLoadFailed"));
      setLogOpen(true);
    } finally {
      setLogLoading(false);
    }
  }, [drive.drive, drive.path, logOpen, t]);

  return (
    <div
      className={`rounded-lg border border-bg-border bg-bg-card p-5 ${
        effectiveStatus === "disabled" ? "opacity-70" : ""
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-bg-elevated">
            <Cloud size={20} className="text-accent-cta" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-text-primary">
              {drive.path ? `${drive.drive} / ${drive.path}` : drive.drive}
            </h3>
            <p className="truncate text-xs text-text-muted">{drive.remote}</p>
          </div>
        </div>
        <StatusBadge status={effectiveStatus} />
      </div>

      {/* Disabled State */}
      {effectiveStatus === "disabled" && (
        <p className="mt-4 text-xs text-text-muted">{t("disabledReason")}</p>
      )}

      {/* Idle State */}
      {effectiveStatus === "idle" && (
        <div className="mt-4 space-y-3">
          {drive.last_result && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
              {drive.last_result.transferred_files === 0 ? (
                <span>{t("alreadyUpToDate")}</span>
              ) : (
                <>
                  <span>
                    {t("filesTransferred", {
                      count: drive.last_result.transferred_files,
                    })}
                  </span>
                  <span>
                    {formatFileSize(drive.last_result.transferred_bytes)}
                  </span>
                </>
              )}
              <span>{formatElapsed(drive.last_result.elapsed_seconds)}</span>
              {drive.last_result.errors > 0 && (
                <span className="text-danger">
                  {t("errorCount", { count: drive.last_result.errors })}
                </span>
              )}
            </div>
          )}
          {drive.last_synced_at && (
            <p className="text-xs text-text-muted">
              {t("lastSynced", { when: formatRelativeTime(t, locale, drive.last_synced_at) })}
            </p>
          )}
          <div className="flex gap-2">
            <button
              onClick={handleStart}
              disabled={actionLoading}
              className="flex items-center gap-1.5 rounded-lg bg-accent-cta px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-cta/80 disabled:bg-sand disabled:text-warm-silver disabled:cursor-not-allowed"
            >
              {actionLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              {t("syncNow")}
            </button>
            <button
              onClick={handleToggleLog}
              disabled={logLoading}
              className="flex items-center gap-1.5 rounded-lg border border-bg-border px-3 py-2 text-sm text-text-muted transition-colors hover:bg-bg-elevated disabled:opacity-50"
            >
              <FileText size={14} />
              {t("viewLog")}
            </button>
          </div>
        </div>
      )}

      {/* Syncing State */}
      {effectiveStatus === "syncing" && (
        <div className="mt-4 space-y-3">
          {activeProgress && (
            <>
              <ProgressBar percent={activeProgress.percent} />
              <div className="flex flex-wrap justify-between gap-2 text-xs text-text-muted">
                <span>
                  {activeProgress.percent.toFixed(1)}%
                  {activeProgress.total_transfers > 0 &&
                    ` (${t("transferProgress", {
                      done: activeProgress.transfers,
                      total: activeProgress.total_transfers,
                    })})`}
                </span>
                <span>
                  {[
                    activeProgress.speed > 0 &&
                      formatSpeed(activeProgress.speed),
                    activeProgress.eta > 0 &&
                      t("eta", { time: formatEta(activeProgress.eta) }),
                  ]
                    .filter(Boolean)
                    .join(" - ")}
                </span>
              </div>
              <div className="text-xs text-text-muted">
                {formatFileSize(activeProgress.bytes_transferred)} /{" "}
                {formatFileSize(activeProgress.total_bytes)}
              </div>
            </>
          )}
          {!activeProgress && (
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <Loader2 size={14} className="animate-spin" />
              <span>{t("startingSync")}</span>
            </div>
          )}
          <button
            onClick={handleCancel}
            disabled={actionLoading}
            className="flex items-center gap-1.5 rounded-lg border border-danger/30 px-4 py-2 text-sm text-danger transition-colors hover:bg-danger/10 disabled:opacity-50"
          >
            {actionLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <XCircle size={14} />
            )}
            {t("cancel")}
          </button>
        </div>
      )}

      {/* Error State */}
      {effectiveStatus === "error" && (
        <div className="mt-4 space-y-3">
          {drive.error_message && (
            <div className={`rounded-lg p-3 text-xs ${
              drive.error_kind === "auth_expired" || remedy
                ? "bg-accent-amber/10 text-accent-amber"
                : "bg-danger/10 text-danger"
            }`}>
              {remedy ? (
                <>
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle size={14} />
                    {t(remedy.title)}
                  </div>
                  <p>{t(remedy.body)}</p>
                </>
              ) : drive.error_kind === "auth_expired" ? (
                <>
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle size={14} />
                    {t("reauthRequired")}
                  </div>
                  <p>{t("reauthInstructions")}</p>
                  {/* Not in the catalogue: it is a command, not prose. */}
                  <code className="mt-1 block rounded bg-bg-elevated px-1.5 py-1">
                    rclone config reconnect &lt;remote&gt;:
                  </code>
                </>
              ) : (
                drive.error_message
              )}
            </div>
          )}
          <div className="flex gap-2">
            <button
              onClick={handleStart}
              disabled={actionLoading}
              className="flex items-center gap-1.5 rounded-lg bg-accent-cta px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-cta/80 disabled:bg-sand disabled:text-warm-silver disabled:cursor-not-allowed"
            >
              {actionLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              {t("retry")}
            </button>
            <button
              onClick={handleToggleLog}
              disabled={logLoading}
              className="flex items-center gap-1.5 rounded-lg border border-bg-border px-3 py-2 text-sm text-text-muted transition-colors hover:bg-bg-elevated disabled:opacity-50"
            >
              <FileText size={14} />
              {t("viewLog")}
            </button>
          </div>
        </div>
      )}

      {/* Log Panel */}
      {logOpen && (
        <div className="mt-4">
          <pre className="max-h-64 overflow-auto rounded-lg bg-bg-primary p-3 text-xs text-text-muted">
            {logContent || t("logEmpty")}
          </pre>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: SyncDriveStatus["status"] }) {
  const t = useTranslations("cloudSync");
  switch (status) {
    case "idle":
      return (
        <span className="flex items-center gap-1 rounded-full bg-accent-teal/10 px-2.5 py-1 text-xs text-accent-teal">
          <CheckCircle size={12} />
          {t("statusIdle")}
        </span>
      );
    case "syncing":
      return (
        <span className="flex items-center gap-1 rounded-full bg-accent-cta/10 px-2.5 py-1 text-xs text-accent-cta">
          <Loader2 size={12} className="animate-spin" />
          {t("statusSyncing")}
        </span>
      );
    case "error":
      return (
        <span className="flex items-center gap-1 rounded-full bg-danger/10 px-2.5 py-1 text-xs text-danger">
          <AlertTriangle size={12} />
          {t("statusError")}
        </span>
      );
    case "disabled":
      return (
        <span className="flex items-center gap-1 rounded-full bg-bg-elevated px-2.5 py-1 text-xs text-text-muted">
          <Ban size={12} />
          {t("statusDisabled")}
        </span>
      );
  }
}
