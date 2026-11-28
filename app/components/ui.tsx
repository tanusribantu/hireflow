import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

type ButtonVariant = "primary" | "ghost";

type BadgeVariant =
  | "match-strong"
  | "match-partial"
  | "match-low"
  | "status-new"
  | "status-screening"
  | "status-interview"
  | "status-offer"
  | "status-rejected"
  | "verified-company";

const badgeClasses: Record<BadgeVariant, string> = {
  "match-strong": "badge-match-strong",
  "match-partial": "badge-match-partial",
  "match-low": "badge-match-low",
  "status-new": "badge-status-new",
  "status-screening": "badge-status-screening",
  "status-interview": "badge-status-interview",
  "status-offer": "badge-status-offer",
  "status-rejected": "badge-status-rejected",
  "verified-company": "badge-verified-company",
};

function joinClasses(...classes: Array<string | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function Button({ variant = "primary", className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button className={joinClasses(variant === "primary" ? "btn-primary" : "btn-ghost", className)} {...props} />;
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={joinClasses("card", className)} {...props} />;
}

export const Panel = Card;

export function Badge({ variant, className, ...props }: HTMLAttributes<HTMLSpanElement> & { variant: BadgeVariant }) {
  return <span className={joinClasses("badge", badgeClasses[variant], className)} {...props} />;
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={joinClasses("input-field", className)} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={joinClasses("input-field", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={joinClasses("input-field", className)} {...props} />;
}
