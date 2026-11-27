import { notFound } from "next/navigation";
import CommitPreview from "./CommitPreview";

// Development-only preview of the commitment screen (no onboarding needed).
export const metadata = { robots: { index: false, follow: false } };

export default function DevCommitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <CommitPreview />;
}
