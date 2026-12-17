import faq from '@site/data/home-faq.json';

/**
 * The homepage FAQ, live. The prerendered copy (HomeContent.astro) and the
 * FAQPage JSON-LD read the same file, so what crawlers index is what people see.
 * The answers are trusted HTML from that repo file: links to guides, nothing else.
 */
export function Faq() {
  return (
    <div class="mx-auto max-w-[44rem] border-ml-fg/10 border-t">
      {faq.map(({ q, a }) => (
        <details key={q} class="group border-ml-fg/10 border-b">
          <summary class="flex cursor-pointer list-none [&::-webkit-details-marker]:hidden items-center justify-between gap-section py-section text-intro text-ml-fg transition-colors hover:text-ml-fg/70">
            {q}
            <svg
              class="size-3.5 shrink-0 text-ml-fg/45 transition-transform duration-ml-base group-open:rotate-45"
              viewBox="0 0 14 14"
              aria-hidden="true"
            >
              <path d="M7 1v12M1 7h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
          </summary>
          <p
            class="m-0 max-w-[62ch] pb-section text-lede leading-prose text-pretty text-ml-fg/65 [&_a]:text-ml-fg [&_a]:underline [&_a]:decoration-ml-fg/30 [&_a]:underline-offset-2"
            dangerouslySetInnerHTML={{ __html: a }}
          />
        </details>
      ))}
    </div>
  );
}
