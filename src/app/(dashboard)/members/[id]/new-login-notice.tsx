"use client";

import { useState, useTransition } from "react";
import { LoginShareCard, type SendLabels } from "@/components/login-share-card";
import type { LoginShare } from "@/modules/members/login-share";
import { dismissNewLoginAction } from "@/modules/members/actions";

/** The new member's login, shown once right after it was made. */
export function NewLoginNotice({ name, share, labels }: { name: string; share: LoginShare; labels: SendLabels }) {
  const [open, setOpen] = useState(true);
  const [, startTransition] = useTransition();
  if (!open) return null;
  return (
    <LoginShareCard
      name={name}
      share={share}
      labels={labels}
      onClose={() => {
        setOpen(false);
        startTransition(() => dismissNewLoginAction());
      }}
    />
  );
}
