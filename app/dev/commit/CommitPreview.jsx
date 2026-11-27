"use client";

import CommitmentScreen from "@/app/components/CommitmentScreen";

// Reloads after the celebration so it can be replayed.
export default function CommitPreview() {
  return (
    <CommitmentScreen
      goal="Clearer skin"
      months={3}
      onBack={() => {}}
      onCommit={() => setTimeout(() => window.location.reload(), 600)}
    />
  );
}
