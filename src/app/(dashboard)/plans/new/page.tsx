import { redirect } from "next/navigation";

/** Replaced by the "Create dues" wizard (see ../page.tsx). */
export default function NewPlanPage() {
  redirect("/collections/generate");
}
