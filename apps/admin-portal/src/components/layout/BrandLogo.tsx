"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  /** Whether to show the brand title beside the emblem. */
  showText?: boolean;
  /** Visual size variant for sidebar/drawer (`md`) vs compact mobile bar (`sm`). */
  size?: "sm" | "md";
  /** Optional callback fired when navigating via the brand link (e.g., closing mobile drawer). */
  onNavigate?: () => void;
  className?: string;
}

/**
 * Shared ECGBC Admin brand mark displaying the official ECGBC emblem and title.
 */
export function BrandLogo({
  showText = true,
  size = "md",
  onNavigate,
  className,
}: BrandLogoProps) {
  const iconBoxSize = size === "sm" ? "h-7 w-7 rounded-md" : "h-8 w-8 rounded-lg";
  const imageSize = size === "sm" ? 24 : 28;
  const imageClass = size === "sm" ? "h-6 w-6" : "h-7 w-7";

  return (
    <Link
      href="/dashboard"
      onClick={onNavigate}
      className={cn(
        "group flex items-center gap-2.5 focus:outline-none",
        className,
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center justify-center bg-white p-0.5 shadow-sm ring-1 ring-zinc-200/80 dark:ring-zinc-700/60 transition-transform group-hover:scale-[1.03]",
          iconBoxSize,
        )}
      >
        <Image
          src="/images/logo.png"
          alt="ECGBC Logo"
          width={imageSize}
          height={imageSize}
          unoptimized
          className={cn("object-contain", imageClass)}
        />
      </div>
      {showText && (
        <div className="flex flex-col leading-tight min-w-0">
          <span className="font-semibold text-sm tracking-tight text-zinc-900 dark:text-white truncate">
            ECGBC Admin
          </span>
          <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
            Council Portal
          </span>
        </div>
      )}
    </Link>
  );
}
