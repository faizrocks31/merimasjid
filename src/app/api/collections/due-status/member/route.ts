import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getDictionary } from "@/i18n";
import { searchMemberDues } from "@/modules/collections/member-dues";

export const dynamic = "force-dynamic";

/** All dues of the member(s) matching ?search= (name or member number). */
export async function GET(request: NextRequest) {
  try {
    const user = await requireStaff();
    if (!can(user.role, "collection:read")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const { locale } = await getDictionary();
    const members = await searchMemberDues(user.masjidId!, searchParams.get("search") ?? "", locale, searchParams.get("memberStatus"));
    return NextResponse.json({ members });
  } catch (err) {
    console.error("Due status member API error:", err);
    return NextResponse.json({ error: "Failed to fetch member dues" }, { status: 500 });
  }
}
