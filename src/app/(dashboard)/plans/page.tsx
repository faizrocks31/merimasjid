import { redirect } from "next/navigation";

/**
 * Per-member contribution plans were replaced by the "Create dues" wizard,
 * which makes monthly/yearly dues for many members at once.
 */
export default function PlansPage() {
  redirect("/collections/generate");
}
