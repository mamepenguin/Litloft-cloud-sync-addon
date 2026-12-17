/**
 * SPEC-ADDON-214 (SPEC-CORE-214 I7): the sync progress bar's fill is drawn at
 * the track's width and scaled with `scaleX(fraction)`, never sized with a
 * percentage width.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import SyncDriveCard from "./SyncDriveCard";
import type { SyncDriveStatus, SyncProgress } from "./api";

vi.mock("./api", async () => {
  const actual = await vi.importActual<typeof import("./api")>("./api");
  return { ...actual, startSync: vi.fn(), cancelSync: vi.fn(), fetchSyncLog: vi.fn() };
});

const progress: SyncProgress = {
  bytes_transferred: 250,
  total_bytes: 1000,
  speed: 10,
  eta: 75,
  percent: 25,
  transfers: 1,
  total_transfers: 4,
};

const syncing: SyncDriveStatus = {
  drive: "photos",
  path: "",
  remote: "gdrive:photos",
  status: "syncing",
  last_synced_at: null,
  last_result: null,
  progress,
} as SyncDriveStatus;

function inline(root: Element, read: (el: HTMLElement) => string): string[] {
  return [root, ...root.querySelectorAll<HTMLElement>("*")].map((el) => read(el as HTMLElement)).filter(Boolean);
}

describe("SPEC-ADDON-214 the sync progress bar", () => {
  it("fills a quarter-done sync with scaleX(0.25) and no percentage width", () => {
    const { container } = render(
      <SyncDriveCard drive={syncing} progress={progress} onSyncStarted={() => {}} />,
    );

    const widths = inline(container, (el) => (/%$/.test(el.style.width) ? el.style.width : ""));
    const scales = inline(container, (el) => el.style.transform.match(/scaleX\(\s*([\d.]+)\s*\)/)?.[1] ?? "");

    expect(widths).not.toContain("25%");
    expect(scales.map(Number).some((f) => Math.abs(f - 0.25) < 1e-6)).toBe(true);
  });
});
