/**
 * Full-area loading state: the routine-step dots lighting in turn, the same
 * signature as the Today hero. Pure CSS (see .tk-loader in globals.css), so it
 * works in server and client components alike.
 */
export default function BrandLoader({ message = "Loading" }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 min-h-[60dvh] w-full flex-col items-center justify-center gap-5 px-4 py-8"
    >
      <div className="tk-loader" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="tk-loader-dot" style={{ "--i": i }} />
        ))}
      </div>
      <p className="text-sm text-muted">{message}</p>
    </div>
  );
}
