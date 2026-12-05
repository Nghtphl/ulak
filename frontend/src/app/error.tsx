"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="wrap-narrow">
      <h1>Something went wrong on this page</h1>
      <p>Nothing was sent or charged by this page. Try again; if it keeps failing, reload the page.</p>
      <p>
        <button type="button" className="btn btn-secondary" onClick={reset}>
          Try again
        </button>
      </p>
    </div>
  );
}
