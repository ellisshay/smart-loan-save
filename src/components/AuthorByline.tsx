import avatar from "@/assets/shay-ellis-avatar.webp";
import { AUTHOR_NAME, AUTHOR_ROLES, AUTHOR_URL, type AuthorTopic } from "@/lib/author";

/** Author signature at the end of an article. The name is a plain crawlable link (rel="author", no nofollow). */
export function AuthorByline({ topic, className = "" }: { topic: AuthorTopic; className?: string }) {
  return (
    <aside
      aria-label="כותב המאמר"
      data-author-byline={topic}
      className={`flex items-center gap-4 rounded-2xl border border-border bg-card p-5 ${className}`}
    >
      <img src={avatar} alt="" width={56} height={56} loading="lazy" decoding="async" className="h-14 w-14 shrink-0 rounded-full object-cover" />
      <p className="text-base leading-relaxed text-foreground/80">
        <a href={AUTHOR_URL} rel="author" className="font-bold text-primary underline underline-offset-4 hover:text-primary/80">
          {AUTHOR_NAME}
        </a>
        , {AUTHOR_ROLES[topic]}.
      </p>
    </aside>
  );
}
