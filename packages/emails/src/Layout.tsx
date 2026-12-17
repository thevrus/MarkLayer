import { ORIGIN } from '@marklayer/brand';
import { Body, Button, Container, Head, Heading, Html, Img, Link, Preview, Text } from '@react-email/components';
import type { ReactNode } from 'react';
import { HEADER } from './header';

/**
 * The shell every MarkLayer email shares. Templates supply a body and a preview
 * line; framing, width and footer live here so a new template cannot drift.
 *
 * Everything is authored in px and hex on purpose — the build rejects `rem`
 * (Outlook ignores it) and the theme only carries the `#`-valued tokens, since
 * `oklch()` renders as black in half the inboxes that exist.
 */
export function Layout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head>
        {/* Without this, Gmail/Apple Mail auto-dark-mode inverts every color:
            the near-black button and white label flip to a washed-out light
            button with black text, and the white page turns charcoal. This
            template has no dark palette to offer instead, so it opts out and
            renders identically everywhere. */}
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      {/* The line a client shows next to the subject. Left out, it fills with whatever text comes first. */}
      <Preview>{preview}</Preview>
      {/* Arial is the landing page's voice, and the one brand face every inbox already has. */}
      <Body className="m-0 bg-white p-0 font-[Arial,Helvetica,sans-serif] text-ml-fg">
        <Container className="mx-auto max-w-[480px] px-section py-region">
          {/* With images blocked this is still the brand: the alt is the picture's own words, in white on the sky's blue. */}
          <Img
            src={`${ORIGIN}/${HEADER.file}`}
            alt="MarkLayer: annotate any website"
            width={HEADER.width}
            height={HEADER.height}
            className="block h-auto w-full rounded-[12px] bg-[#4a5885] text-[17px] font-bold text-white"
          />
          {children}
          <Text className="m-0 mt-module text-[15px] leading-[23px] text-[#595959]">
            <Link href={ORIGIN} className="text-[#595959] underline">
              marklayer.app
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <Heading className="m-0 mt-region text-[32px] font-normal leading-[39px] tracking-[-0.02em] text-ml-fg">
      {children}
    </Heading>
  );
}

export function Lead({ children }: { children: ReactNode }) {
  return <Text className="m-0 mb-section mt-group text-[17px] leading-[27px] text-[#4d4d4d]">{children}</Text>;
}

/** The one button, and the same address in the open: some clients strip the anchor, and a mail with no visible URL is a dead end. */
export function Action({ href, children }: { href: string; children: ReactNode }) {
  return (
    <>
      <Button
        href={href}
        className="inline-block rounded-[8px] bg-ml-btn px-section py-panel text-[16px] font-bold text-ml-btn-fg no-underline"
      >
        {children}
      </Button>
      <Fine>
        Button not working? Open this link:
        <br />
        {/* A real link in our own grey; left as bare text, Apple Mail autolinks it in system blue. */}
        <Link href={href} className="break-all text-[#595959] underline">
          {href}
        </Link>
      </Fine>
    </>
  );
}

export function Fine({ children }: { children: ReactNode }) {
  return <Text className="m-0 mt-section text-[15px] leading-[23px] text-[#595959]">{children}</Text>;
}
