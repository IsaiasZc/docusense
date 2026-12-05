type Status = "processing" | "pending_review" | "approved";

const styles: Record<Status, string> = {
  processing: "bg-amber-100 text-amber-800",
  pending_review: "bg-blue-100 text-blue-800",
  approved: "bg-emerald-100 text-emerald-800",
};

const labels: Record<Status, string> = {
  processing: "Processing",
  pending_review: "Pending review",
  approved: "Approved",
};

export default function StatusBadge({ status }: { status: string }) {
  const normalized = (
    status in styles ? status : "pending_review"
  ) as Status;

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[normalized]}`}
    >
      {labels[normalized]}
    </span>
  );
}
