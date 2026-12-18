"use client";

/**
 * Shown when a page or a save fails unexpectedly. Without this, a failed save could leave the
 * person on a different page with no message. Entries are saved only when the server confirms them.
 */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-semibold">Something did not save</h1>
      <p className="text-sm text-muted">
        Nothing was saved. Check the entry and try again. If a photo was attached, try a smaller photo or a PDF.
      </p>
      <button type="button" onClick={() => reset()} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white">
        Try again
      </button>
    </div>
  );
}
