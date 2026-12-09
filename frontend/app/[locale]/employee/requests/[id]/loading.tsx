import { RequestDetailSkeleton } from "@/components/requests/loading-skeletons";

// Shown at once while the request and its document list load.
export default function Loading() {
  return <RequestDetailSkeleton />;
}
