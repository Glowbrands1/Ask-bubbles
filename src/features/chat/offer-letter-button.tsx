"use client";

import { useState } from "react";
import { FilePlus2 } from "lucide-react";

import { OFFER_LETTER_ROLES } from "@/lib/forms/offer-letter-library";
import { cn } from "@/lib/utils/cn";

/**
 * OFFER LETTER, THEN THE ROLE.
 *
 * The empty chat and the Home shortcut row already start a form by sending a
 * sentence. This one asks which role first — Assistant Manager or General
 * Manager — and only then sends the sentence that opens that letter.
 */
export function OfferLetterButton({
  onChoose,
  variant,
  className,
}: {
  /** Sends the chosen role's request. The chat path is what opens the template. */
  onChoose: (phrase: string) => void;
  /** `chip` matches the empty-chat starters. `shortcut` matches the Home row. */
  variant: "chip" | "shortcut";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const chip =
    "rounded-full border border-border bg-surface px-3.5 py-2 text-left text-[13px] font-medium text-foreground transition-colors hover:border-primary hover:bg-hover-surface";
  const shortcut =
    "inline-flex h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] border-[1.5px] border-primary bg-primary-soft px-4 text-[14px] font-semibold text-primary-soft-foreground transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foreground max-sm:w-full";
  const face = variant === "chip" ? chip : shortcut;

  if (!open) {
    return (
      <button type="button" className={cn(face, className)} onClick={() => setOpen(true)}>
        {variant === "shortcut" ? <FilePlus2 className="size-4 shrink-0" aria-hidden /> : null}
        Offer Letter
      </button>
    );
  }

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-2", className)} role="group" aria-label="Which role is this offer letter for?">
      <span className={variant === "chip" ? "text-[13px] font-medium text-foreground" : "text-[14px] font-semibold text-foreground"}>
        Offer Letter — which role?
      </span>
      {OFFER_LETTER_ROLES.map((role) => (
        <button key={role.label} type="button" className={face} onClick={() => onChoose(role.phrase)}>
          {role.label}
        </button>
      ))}
    </span>
  );
}
