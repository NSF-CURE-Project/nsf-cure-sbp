"use client";

import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  Mail,
  Phone,
  Play,
  UserRound,
  Youtube,
} from "lucide-react";
import { PayloadRichText } from "@/components/ui/payloadRichText";
import { Button } from "@/components/ui/button";
import type { PageLayoutBlock } from "@/lib/payloadSdk/types";
import { getPayloadBaseUrl } from "@/lib/payloadSdk/payloadUrl";
import { extractLessonSections } from "@/lib/lessons/toc";
import practiceTitles from "@/lib/practice/titles.generated.json";
import { newPracticeVariant, practicePath } from "@/lib/practice/slugs";
import { LessonPracticeCard } from "@/components/lessons/LessonPracticeCard";
import {
  CalloutBlockView,
  CheckpointBlockView,
  DefinitionBlockView,
  LessonSummaryBlockView,
  WorkedExampleBlockView,
} from "@/components/lessons/blocks";

// Heavy interactive blocks (mathjs / katex / state machines) — load on demand
// so non-problem/quiz pages don't pay for them in the initial bundle.
const QuizBlockComponent = dynamic(
  () =>
    import("@/components/quiz/QuizBlock").then((m) => ({
      default: m.QuizBlock,
    })),
  { ssr: false }
);
const CMS_URL = getPayloadBaseUrl();

const resolveMediaUrl = (media?: unknown): string | null => {
  if (!media) return null;
  if (typeof media === "string") {
    return media.startsWith("http") ? media : `${CMS_URL}${media}`;
  }
  if (typeof media === "object" && "url" in media) {
    const url = (media as { url?: string }).url;
    if (!url) return null;
    return url.startsWith("http") ? url : `${CMS_URL}${url}`;
  }
  return null;
};

const resolveContactPhoto = (photo?: unknown): string | null =>
  resolveMediaUrl(photo);

const VIDEO_SNAP_WIDTHS = [480, 720, 960];

type SectionTitleSize = "sm" | "md" | "lg";

const getTitleTag = (size?: SectionTitleSize) => {
  if (size === "lg") return "h2";
  if (size === "sm") return "h4";
  return "h3";
};

const getTitleClass = (size?: SectionTitleSize) => {
  if (size === "lg") return "text-3xl";
  if (size === "sm") return "text-lg";
  return "text-2xl";
};

const isRichTextValue = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object";

const renderText = (value?: string) =>
  value ? <p className="text-foreground leading-7">{value}</p> : null;

const renderRichTextOrText = (value?: unknown, className?: string) => {
  if (!value) return null;
  if (isRichTextValue(value)) {
    return (
      <PayloadRichText
        content={
          value as unknown as Parameters<typeof PayloadRichText>[0]["content"]
        }
        className={
          className ??
          "prose dark:prose-invert prose-invert leading-7 max-w-none text-foreground"
        }
      />
    );
  }
  if (typeof value === "string") {
    return <div className="text-muted-foreground leading-7">{value}</div>;
  }
  return null;
};

const getSnappedWidth = (current: number, max: number) => {
  const candidates = VIDEO_SNAP_WIDTHS.filter((width) => width <= max);
  const options = candidates.length ? candidates : [max];
  if (max && !options.includes(max)) {
    options.push(max);
  }
  return options.reduce((closest, width) => {
    return Math.abs(width - current) < Math.abs(closest - current)
      ? width
      : closest;
  }, options[0]);
};

const parseYouTubeTime = (value: string | null): number | null => {
  if (!value) return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;

  if (/^\d+$/.test(raw)) {
    const seconds = Number.parseInt(raw, 10);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  }

  const parts = raw.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/);
  if (!parts) return null;

  const hours = Number.parseInt(parts[1] ?? "0", 10);
  const minutes = Number.parseInt(parts[2] ?? "0", 10);
  const seconds = Number.parseInt(parts[3] ?? "0", 10);
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? total : null;
};

const getYouTubeEmbedData = (
  rawUrl: string
): { videoId: string; startAt?: number } | null => {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const pathSegments = parsed.pathname.split("/").filter(Boolean);

  let videoId: string | null = null;
  if (host === "youtu.be") {
    videoId = pathSegments[0] ?? null;
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    if (parsed.pathname === "/watch") {
      videoId = parsed.searchParams.get("v");
    } else if (
      pathSegments[0] === "embed" ||
      pathSegments[0] === "shorts" ||
      pathSegments[0] === "live"
    ) {
      videoId = pathSegments[1] ?? null;
    }
  }

  if (!videoId) return null;
  const normalizedId = videoId.trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(normalizedId)) return null;

  const startAt =
    parseYouTubeTime(parsed.searchParams.get("t")) ??
    parseYouTubeTime(parsed.searchParams.get("start")) ??
    undefined;

  return { videoId: normalizedId, startAt };
};

function SnappingVideo({
  url,
  caption,
}: {
  url: string;
  caption?: string | null;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [snappedWidth, setSnappedWidth] = useState<number | null>(null);

  const snapToNearest = useCallback(() => {
    const frame = frameRef.current;
    if (!frame || !frame.parentElement) return;
    const parentWidth = frame.parentElement.getBoundingClientRect().width;
    const currentWidth = frame.getBoundingClientRect().width;
    const nextWidth = getSnappedWidth(currentWidth, parentWidth);
    setSnappedWidth(nextWidth);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const frame = frameRef.current;
      if (!frame || !frame.parentElement) return;
      const parentWidth = frame.parentElement.getBoundingClientRect().width;
      if (snappedWidth && snappedWidth > parentWidth) {
        setSnappedWidth(getSnappedWidth(parentWidth, parentWidth));
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [snappedWidth]);

  return (
    <section data-wide="true" className="w-full space-y-3">
      <figure
        ref={frameRef}
        className="w-full min-w-[280px] max-w-full overflow-hidden rounded-lg border border-border/70 bg-card p-1 shadow-[0_12px_32px_rgba(15,23,42,0.08)]"
        style={{
          resize: "horizontal",
          width: snappedWidth ? `${snappedWidth}px` : undefined,
        }}
        onPointerUp={snapToNearest}
        onMouseUp={snapToNearest}
        onTouchEnd={snapToNearest}
      >
        <div className="aspect-video w-full overflow-hidden rounded-md bg-slate-950">
          <video
            src={url}
            controls
            playsInline
            className="h-full w-full object-contain"
            onEnded={() => {
              if (typeof window !== "undefined") {
                window.dispatchEvent(
                  new CustomEvent("lesson-progress", {
                    detail: { type: "video-ended" },
                  })
                );
              }
            }}
          />
        </div>
        {caption && (
          <figcaption className="px-2 py-2 text-sm leading-6 text-muted-foreground">
            {caption}
          </figcaption>
        )}
      </figure>
    </section>
  );
}

function YouTubeVideoCard({
  url,
  caption,
}: {
  url: string;
  caption?: string | null;
}) {
  const embedData = getYouTubeEmbedData(url);
  const [isPlaying, setIsPlaying] = useState(false);

  if (!embedData) return null;

  const { videoId, startAt } = embedData;
  const query = new URLSearchParams({
    rel: "0",
    playsinline: "1",
  });
  if (startAt) query.set("start", String(startAt));

  const embedUrl = `https://www.youtube.com/embed/${videoId}?${query.toString()}`;
  const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return (
    <section data-wide="true" className="w-full space-y-3">
      <figure className="overflow-hidden rounded-lg border border-border/70 bg-card shadow-[0_12px_32px_rgba(15,23,42,0.08)]">
        <div className="relative aspect-video w-full">
          {isPlaying ? (
            <iframe
              src={embedUrl}
              title="Embedded YouTube video"
              className="absolute inset-0 h-full w-full"
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <button
              type="button"
              className="group absolute inset-0 flex h-full w-full items-center justify-center overflow-hidden bg-slate-950 text-white transition-colors"
              onClick={() => setIsPlaying(true)}
              aria-label="Play YouTube video"
            >
              <Image
                src={thumbnailUrl}
                alt="Video thumbnail"
                fill
                sizes="(max-width: 1024px) 100vw, 960px"
                className="object-cover opacity-90 transition duration-300 group-hover:scale-[1.02] group-hover:opacity-100"
              />
              <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/25" />
              <span className="absolute left-4 top-4 z-10 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/45 px-3 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-white/90 backdrop-blur-sm">
                <Youtube className="h-3.5 w-3.5" aria-hidden="true" />
                Video
              </span>
              <span className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-white/95 text-slate-950 shadow-[0_14px_34px_rgba(0,0,0,0.28)] transition duration-200 group-hover:scale-105 group-hover:bg-white">
                <Play
                  className="ml-1 h-7 w-7 fill-current"
                  aria-hidden="true"
                />
              </span>
              <span className="absolute bottom-4 left-4 right-4 z-10 flex items-end justify-between gap-4">
                <span className="min-w-0 text-left text-sm font-semibold leading-6 text-white">
                  Play video
                </span>
                <span className="hidden rounded-full border border-white/20 bg-black/40 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur-sm sm:inline-flex">
                  YouTube
                </span>
              </span>
            </button>
          )}
        </div>
        {caption && (
          <figcaption className="px-4 py-3 text-sm leading-6 text-muted-foreground">
            {caption}
          </figcaption>
        )}
      </figure>
    </section>
  );
}

export function PageLayout({
  blocks,
  className = "space-y-10",
  heroLogo,
  lessonId,
}: {
  blocks?: PageLayoutBlock[] | null;
  className?: string;
  heroLogo?: {
    src: string;
    alt: string;
    width?: number;
    height?: number;
    className?: string;
  };
  lessonId?: string;
}) {
  const pathname = usePathname();
  const hasPractice = Boolean(lessonId && blocks?.some((block) => block.blockType === "practiceProblem"));
  const [practiceProgress, setPracticeProgress] = useState<{ lessonId: string; statuses: Record<string, number> }>();
  const [practiceSeeds, setPracticeSeeds] = useState<Record<string, string>>({});

  // Fresh variant seeds per practice block, generated after mount so
  // SSR HTML matches hydration. Links built before this runs omit
  // ?variant= and hit the server redirect fallback on the problem page.
  useEffect(() => {
    if (!hasPractice) return;
    setPracticeSeeds((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const block of blocks ?? []) {
        if (block.blockType !== "practiceProblem") continue;
        const key = `${block.assignmentKey}:${block.problemId}`;
        if (!next[key]) {
          next[key] = newPracticeVariant();
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [blocks, hasPractice]);
  useEffect(() => {
    if (!hasPractice || !lessonId) return;
    const controller = new AbortController();
    function refresh() {
      void fetch(`/api/practice-attempts/status?lesson=${encodeURIComponent(lessonId!)}`, {
        signal: controller.signal,
      }).then(async (response) => {
        if (!response.ok) return;
        const result = await response.json();
        if (!controller.signal.aborted) setPracticeProgress({ lessonId: lessonId!, statuses: result.statuses ?? {} });
      }).catch(() => undefined);
    }
    refresh();
    window.addEventListener("pageshow", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", refresh);
    };
  }, [hasPractice, lessonId]);
  if (!blocks?.length) return null;
  const firstHeroIndex = blocks.findIndex(
    (block) => block.blockType === "heroBlock"
  );
  // Pre-compute anchor ids for heading blocks so the rendered headings and
  // the table-of-contents in LessonSidebar share the exact same slugs.
  const sections = extractLessonSections(blocks);
  const sectionIdByIndex = new Map(sections.map((s) => [s.index, s.id]));

  return (
    <div className={className}>
      {blocks.map((block, idx) => {
        if (block.blockType === "heroBlock") {
          const shouldShowLogo = !!heroLogo && idx === firstHeroIndex;
          return (
            <section key={block.id ?? idx} className="space-y-4">
              <div className="flex items-center gap-3">
                {shouldShowLogo ? (
                  <Image
                    src={heroLogo.src}
                    alt={heroLogo.alt}
                    width={heroLogo.width ?? 48}
                    height={heroLogo.height ?? 48}
                    priority
                    fetchPriority="high"
                    className={
                      heroLogo.className ?? "h-10 w-auto opacity-80 grayscale"
                    }
                  />
                ) : null}
                <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">
                  {block.title}
                </h1>
              </div>
              {block.subtitle && (
                <p className="text-muted-foreground leading-7">
                  {block.subtitle}
                </p>
              )}
              {block.buttonLabel && block.buttonHref && (
                <Button asChild>
                  <a href={block.buttonHref}>{block.buttonLabel}</a>
                </Button>
              )}
            </section>
          );
        }

        if (block.blockType === "sectionTitle") {
          const TitleTag = getTitleTag(block.size);
          const titleClass = getTitleClass(block.size);
          const anchorId = sectionIdByIndex.get(idx);
          return (
            <section
              key={block.id ?? idx}
              id={anchorId}
              className="space-y-2 scroll-mt-24"
            >
              <TitleTag className={`${titleClass} font-semibold`}>
                {block.title}
              </TitleTag>
              {block.subtitle && (
                <p className="text-muted-foreground leading-7">
                  {block.subtitle}
                </p>
              )}
            </section>
          );
        }

        if (block.blockType === "textSection") {
          const TitleTag = getTitleTag(block.size);
          const titleClass = getTitleClass(block.size);
          const anchorId = sectionIdByIndex.get(idx);
          return (
            <section
              key={block.id ?? idx}
              id={anchorId}
              className="space-y-3 scroll-mt-24"
            >
              {block.title && (
                <TitleTag className={`${titleClass} font-semibold`}>
                  {block.title}
                </TitleTag>
              )}
              {block.subtitle && (
                <p className="text-muted-foreground leading-7">
                  {block.subtitle}
                </p>
              )}
              {renderRichTextOrText(
                block.body,
                "prose dark:prose-invert prose-invert leading-7 max-w-none text-foreground"
              )}
            </section>
          );
        }

        if (block.blockType === "sectionBlock") {
          const TitleTag = getTitleTag(block.size);
          const titleClass = getTitleClass(block.size);
          const anchorId = sectionIdByIndex.get(idx);
          return (
            <section
              key={block.id ?? idx}
              id={anchorId}
              className="space-y-2 scroll-mt-24"
            >
              <TitleTag className={`${titleClass} font-semibold`}>
                {block.title}
              </TitleTag>
              {renderRichTextOrText(
                block.text,
                "prose dark:prose-invert prose-invert leading-7 max-w-none text-muted-foreground"
              )}
            </section>
          );
        }

        if (block.blockType === "richTextBlock") {
          return (
            <section key={block.id ?? idx}>
              {renderRichTextOrText(
                block.body,
                "prose dark:prose-invert prose-invert leading-7 max-w-none text-foreground"
              )}
            </section>
          );
        }

        if (block.blockType === "textBlock") {
          return (
            <section key={block.id ?? idx}>{renderText(block.text)}</section>
          );
        }

        if (block.blockType === "videoBlock") {
          const externalUrl = typeof block.url === "string" ? block.url : "";
          const youtubeUrl = getYouTubeEmbedData(externalUrl)
            ? externalUrl
            : "";
          if (youtubeUrl) {
            return (
              <YouTubeVideoCard
                key={block.id ?? idx}
                url={youtubeUrl}
                caption={block.caption}
              />
            );
          }

          const url = resolveMediaUrl(block.video ?? block.url ?? null);
          if (!url) return null;
          return (
            <SnappingVideo
              key={block.id ?? idx}
              url={url}
              caption={block.caption}
            />
          );
        }

        if (block.blockType === "listBlock") {
          const items = block.items ?? [];
          const ordered = block.listStyle === "ordered";
          const ListTag = ordered ? "ol" : "ul";
          const listClass = ordered ? "list-decimal" : "list-disc";
          return (
            <section key={block.id ?? idx} className="space-y-3">
              {block.title && (
                <h2 className="text-2xl font-semibold">{block.title}</h2>
              )}
              {items.length ? (
                <ListTag className={`${listClass} pl-6 space-y-1`}>
                  {items.map((item, itemIdx) => (
                    <li key={item.id ?? itemIdx}>{item.text}</li>
                  ))}
                </ListTag>
              ) : (
                <p className="text-sm text-muted-foreground">No items yet.</p>
              )}
            </section>
          );
        }

        if (block.blockType === "stepsList") {
          const steps = block.steps ?? [];
          return (
            <section key={block.id ?? idx} className="space-y-6">
              {block.title && (
                <h2 className="text-2xl font-semibold">{block.title}</h2>
              )}
              {steps.length ? (
                <ol className="list-decimal pl-6 space-y-4 text-foreground">
                  {steps.map((step, stepIdx) => (
                    <li key={step.id ?? stepIdx} className="space-y-2">
                      <div className="text-lg font-semibold">
                        {step.heading}
                      </div>
                      {renderRichTextOrText(
                        step.description,
                        "prose dark:prose-invert prose-invert leading-7 max-w-none text-muted-foreground"
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">No steps yet.</p>
              )}
            </section>
          );
        }

        if (block.blockType === "practiceProblem") {
          if (!lessonId) return null;
          const query = new URLSearchParams({
            lesson: lessonId,
            assignment: block.assignmentKey,
          });
          const seed = practiceSeeds[`${block.assignmentKey}:${block.problemId}`];
          if (seed) query.set("variant", seed);
          if (pathname?.startsWith("/classes/")) query.set("from", pathname);
          const title =
            (practiceTitles as Record<string, string | undefined>)[
              block.problemId
            ] ?? "Practice problem";
          const status =
            practiceProgress?.lessonId === lessonId
              ? practiceProgress.statuses[
                  `${block.assignmentKey}:${block.problemId}`
                ]
              : undefined;
          return (
            <LessonPracticeCard
              key={block.id ?? idx}
              href={practicePath(block.problemId, query)}
              title={title}
              required={Boolean(block.requiredPractice)}
              status={status}
            />
          );
        }

        if (block.blockType === "buttonBlock") {
          return (
            <section key={block.id ?? idx}>
              <Button asChild>
                <a href={block.href}>{block.label}</a>
              </Button>
            </section>
          );
        }

        if (block.blockType === "resourcesList") {
          const resources = block.resources ?? [];
          return (
            <section key={block.id ?? idx} className="space-y-4">
              <div>
                <h2 className="text-2xl font-semibold">
                  {block.title ?? "Resources"}
                </h2>
                {block.description && (
                  <p className="text-sm text-muted-foreground mt-1">
                    {block.description}
                  </p>
                )}
              </div>
              <ul className="space-y-3">
                {resources.length ? (
                  resources.map((item, itemIdx) => (
                    <li
                      key={item.id ?? itemIdx}
                      className="border-t border-border/60 py-4 first:border-t-0"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-semibold leading-tight">
                            {item.title}
                          </p>
                          {item.description && (
                            <p className="text-sm text-muted-foreground mt-1">
                              {item.description}
                            </p>
                          )}
                        </div>
                        {item.type && item.type !== "link" ? (
                          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            {item.type}
                          </span>
                        ) : null}
                      </div>
                      {item.url?.startsWith("/") ? (
                        <Link
                          href={item.url}
                          className="mt-2 inline-flex items-center gap-1 text-primary text-sm font-semibold underline underline-offset-4 hover:no-underline"
                        >
                          {item.linkLabel?.trim() || "Open"}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      ) : (
                        <a
                          href={item.url}
                          className="mt-2 inline-flex items-center gap-1 text-primary text-sm font-semibold underline underline-offset-4 hover:no-underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          {item.linkLabel?.trim() || "Open"}
                        </a>
                      )}
                    </li>
                  ))
                ) : (
                  <li className="text-sm text-muted-foreground">
                    No resources yet.
                  </li>
                )}
              </ul>
            </section>
          );
        }

        if (block.blockType === "contactsList") {
          const contacts = block.contacts ?? [];
          const groupByCategory = block.groupByCategory !== false;
          const staff = contacts.filter(
            (c) => (c.category ?? "").toLowerCase() === "staff"
          );
          const technical = contacts.filter(
            (c) => (c.category ?? "").toLowerCase() === "technical"
          );
          const other = contacts.filter(
            (c) =>
              !["staff", "technical"].includes((c.category ?? "").toLowerCase())
          );
          const sections = groupByCategory
            ? [
                { label: "Staff Contact Information", items: staff },
                {
                  label: "Technical Staff Contact Information",
                  items: technical,
                },
                { label: "Other Contacts", items: other },
              ].filter((section) => section.items.length > 0)
            : [{ label: block.title ?? "Contacts", items: contacts }];
          return (
            <section key={block.id ?? idx} className="space-y-7">
              <div className="border-b border-border/60 pb-5">
                <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                  {block.title ?? "Contacts"}
                </h2>
                {block.description && (
                  <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                    {block.description}
                  </p>
                )}
              </div>
              {contacts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No contact information available.
                </p>
              ) : (
                <div className="space-y-8">
                  {sections.map((section, sectionIdx) => (
                    <section key={sectionIdx} className="space-y-3">
                      {groupByCategory && (
                        <div className="flex items-center gap-3">
                          <div className="h-px flex-1 bg-border/70" />
                          <h3 className="text-lg font-semibold tracking-tight text-foreground">
                            {section.label}
                          </h3>
                          <div className="h-px flex-1 bg-border/70" />
                        </div>
                      )}
                      <div className="divide-y divide-border/60 border-y border-border/60">
                        {section.items.map((person, personIdx) => {
                          const photoUrl = resolveContactPhoto(person.photo);
                          return (
                            <article
                              key={person.id ?? personIdx}
                              className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="flex min-w-0 items-start gap-4">
                                {photoUrl ? (
                                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border border-border/40">
                                    <Image
                                      src={photoUrl}
                                      alt={person.name ?? "Contact photo"}
                                      fill
                                      className="object-cover"
                                    />
                                  </div>
                                ) : (
                                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                                    <UserRound className="h-6 w-6" />
                                  </div>
                                )}
                                <div className="min-w-0 space-y-1">
                                  <h3 className="text-lg font-semibold text-foreground">
                                    {person.name}
                                  </h3>
                                  {person.title ? (
                                    <p className="text-sm font-medium text-muted-foreground">
                                      {person.title}
                                    </p>
                                  ) : (
                                    <p className="text-sm text-muted-foreground">
                                      Program Contact
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="space-y-2 text-sm sm:min-w-[13rem] sm:text-right">
                                {person.email ? (
                                  <a
                                    href={`mailto:${person.email}`}
                                    className="inline-flex max-w-full items-center gap-2 text-emerald-700 underline-offset-2 hover:underline"
                                  >
                                    <Mail className="h-4 w-4 shrink-0" />
                                    <span className="truncate">
                                      {person.email}
                                    </span>
                                  </a>
                                ) : null}
                                {person.phone ? (
                                  <a
                                    href={`tel:${person.phone}`}
                                    className="inline-flex max-w-full items-center gap-2 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                  >
                                    <Phone className="h-4 w-4 shrink-0" />
                                    <span>{person.phone}</span>
                                  </a>
                                ) : null}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </section>
          );
        }

        if (block.blockType === "quizBlock") {
          return (
            <QuizBlockComponent
              key={block.id ?? idx}
              block={block}
              lessonId={lessonId}
            />
          );
        }

        // Lesson learning blocks. Distinct visual identities so the page
        // stops feeling like uninterrupted body copy and starts feeling
        // like guided instruction.
        if (block.blockType === "callout") {
          return <CalloutBlockView key={block.id ?? idx} block={block} />;
        }
        if (block.blockType === "definition") {
          return <DefinitionBlockView key={block.id ?? idx} block={block} />;
        }
        if (block.blockType === "workedExample") {
          return <WorkedExampleBlockView key={block.id ?? idx} block={block} />;
        }
        if (block.blockType === "checkpoint") {
          return <CheckpointBlockView key={block.id ?? idx} block={block} />;
        }
        if (block.blockType === "lessonSummary") {
          return <LessonSummaryBlockView key={block.id ?? idx} block={block} />;
        }

        return null;
      })}
    </div>
  );
}
