"use client";

import { useEffect } from "react";

/**
 * Shown in place of a page (the menu and any notice above it stay) when the page
 * or an action on it fails. The usual cause people can fix is a frozen masjid,
 * which the notice above already explains, so say that first.
 */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-white p-6 text-center">
      <h1 className="text-lg font-semibold text-[var(--ink)]">यह काम नहीं हो पाया · This could not be done</h1>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">
        अगर ऊपर लिखा है कि मस्जिद फ़्रीज़ है, तो अभी कुछ जोड़ा या बदला नहीं जा सकता; देखना और रसीद प्रिंट करना चालू है।
      </p>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">
        If the notice above says the masjid is frozen, nothing can be added or changed right now; viewing and printing receipts still work.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 inline-flex h-11 items-center justify-center rounded-lg bg-[var(--brand)] px-5 text-sm font-medium text-white"
      >
        फिर कोशिश करें · Try again
      </button>
    </div>
  );
}
