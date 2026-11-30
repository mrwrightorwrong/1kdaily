import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The mark is cropped from the supplied 1kDaily lockup (no redrawing), so the
 * app uses the same artwork as the brand loader and the favicon.
 */
export function LogoMark({
  className,
  title = "1kDaily",
}: {
  readonly className?: string;
  readonly title?: string;
}) {
  return (
    <Image
      src="/brand/icon-192.png"
      alt={title}
      width={32}
      height={32}
      priority
      className={cn("size-8 shrink-0 object-contain", className)}
    />
  );
}

const wordmarkSize = {
  sm: "text-[0.9375rem]",
  md: "text-[1.0625rem]",
  lg: "text-xl",
} as const;

const markSize = {
  sm: "size-7",
  md: "size-8",
  lg: "size-10",
} as const;

export function Logo({
  tone = "light",
  size = "md",
  href = "/",
  withWordmark = true,
  className,
}: {
  readonly tone?: "light" | "dark";
  readonly size?: keyof typeof wordmarkSize;
  readonly href?: string | null;
  readonly withWordmark?: boolean;
  readonly className?: string;
}) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markSize[size]} />
      {withWordmark ? (
        <span
          className={cn(
            "font-semibold tracking-[-0.02em]",
            wordmarkSize[size],
            tone === "dark" ? "text-white" : "text-ink-900",
          )}
        >
          1k
          <span className={tone === "dark" ? "text-brand-300" : "text-brand-600"}>Daily</span>
        </span>
      ) : null}
    </span>
  );

  if (!href) return content;

  return (
    <Link href={href} className="rounded-lg" aria-label="1kDaily home">
      {content}
    </Link>
  );
}
