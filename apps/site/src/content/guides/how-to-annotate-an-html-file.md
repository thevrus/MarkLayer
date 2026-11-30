---
order: 16
title: "How to Get Feedback on an HTML File, Zip or Claude Artifact"
description: "Upload an HTML page, a zipped site or an exported Claude artifact and send one link that anyone can comment on, with no account. Limits and steps."
h1: "How to annotate an HTML file, a zip or a Claude artifact"
nav: "Annotate HTML or a zip"
intro: "A prototype that exists only as a file on your laptop is the hardest thing to get feedback on. Email the .html and the reviewer opens it with its stylesheet missing. Send a screenshot and nobody can click anything. A Claude artifact has a share link, but people who open that link can't comment. MarkLayer takes the file itself: upload one HTML page, or a zip of a page with its CSS, scripts, images and other pages, and you get a live, clickable page behind a link that anyone can annotate without an account."
bottomLine: "To get comments on an HTML file, upload it to marklayer.app instead of attaching it to an email. A single self-contained page goes up as it is, up to 5MB. A page that loads its own CSS, scripts, images or fonts goes up as a zip, up to 10MB, and links between its pages keep working. For a Claude artifact, export it as HTML or as a zip and upload that, because a claude.ai link opens only inside Claude. Every route ends in one link: whoever opens it sees the real, running page, pins comments to its elements and replies to yours, with no account and nothing to install."
published: 2026-11-30
modified: 2026-11-30
faq:
  - q: "How do I share an HTML file for feedback?"
    a: "Upload it rather than attaching it. Drop the .html file onto marklayer.app, or pick it under the HTML tab, and it opens as a live page with an annotation layer over it. Press Share and send the link. The reviewer sees the page running, clicks through it, pins comments to its elements and replies under yours, all without an account or an install. A single page can be up to 5MB."
  - q: "Can I upload a zip of a website or prototype?"
    a: "Yes. Zip the folder that holds the page and its CSS, JavaScript, images, fonts and any other pages, and upload the zip, up to 10MB. MarkLayer unpacks it, finds the page to open (index.html at the top of the zip first) and serves every file at its own path, so relative links, stylesheets and scripts resolve the way they did on your machine. Unpacked, the zip can hold up to 200 files and 20MB."
  - q: "How do I annotate a Claude artifact?"
    a: "Export it, then upload the file. Anthropic's help centre says Claude designs export as a .zip or as standalone HTML, among other formats, and older chat artifacts have a download control at the top of the artifact panel. Upload the HTML file or the zip to marklayer.app. Pasting a claude.ai link does not work, because those pages need you to be signed in to Claude, so MarkLayer would never see the artifact itself."
  - q: "Why not just send the Claude artifact's own share link?"
    a: "Because the people who open it can't comment. Anthropic's sharing documentation says people who open an artifact shared with anyone who has the link can't see or add comments. Commenting is limited to people you invite by email, and it is switched off on an artifact that is also shared by link. MarkLayer's link lets anyone who opens it comment, with no account."
  - q: "Do JavaScript and links work in an uploaded page?"
    a: "Yes. The page runs as it would in a browser tab, scripts included, so a prototype's menus, tabs and forms still respond. In a zip, a link from one page to another opens the second page in the same review. All the annotation tools work, the element inspector and measure included, because unlike a PDF an HTML upload has real elements to point at."
  - q: "Which files in a zip are kept?"
    a: "Everything a web page normally loads: HTML, CSS, JavaScript, JSON, SVG, PNG, JPEG, GIF, WebP, AVIF, icons, BMP, web fonts, MP4 and WebM video, common audio formats, PDF, WebAssembly, and plain text, CSV, XML, source maps and web manifests. Any other kind of file is left out, and so are the __MACOSX folder and hidden files a Mac adds to a zip."
  - q: "Who can see an uploaded page, and how long is it kept?"
    a: "Anyone you give the link to. The page is not indexed by search engines, but it is not password-protected either, so don't upload a page with secrets in it. It is deleted on the same clock as the link: 90 days after anyone last opened it."
---

## Why an HTML file is hard to get feedback on

A single `.html` file looks portable, but it usually isn't. Most pages load things that sit beside them: a `styles.css`, an `app.js`, an `images/` folder. Attach only the HTML to an email and the reviewer gets unstyled text with broken image icons. Attach the whole folder and they have to unzip it, find the right file and open it locally, and then their notes come back as a list in an email: "the button on the second screen, the blue one".

Screenshots fix the rendering and lose everything else. A screenshot can't be clicked, scrolled or resized, so the reviewer can't see the hover state, the second tab or the mobile layout.

What you want is the page itself, running, at a link, with somewhere to comment on it.

## Upload one HTML page

For a self-contained page, meaning everything it needs is inside the one file or loaded from a public URL:

1. Open [marklayer.app](https://marklayer.app) and choose the HTML tab, or drag the file anywhere onto the page.
2. The page opens live, with the annotation toolbar over it. Single pages can be up to 5MB.
3. Draw, pin comments to elements, highlight text, measure spacing.
4. Press Share and send the link.

The reviewer opens the link in any browser. No account, no extension. They see your marks, add their own and reply under each comment, and if you are both in the page at once you see each other's cursors.

## Upload a zip when the page has its own files

If the page loads CSS, scripts, images or fonts from files next to it, or links to other pages of its own, zip the folder and upload the zip. On a Mac, right-click the folder and choose Compress. On Windows, right-click it and choose Send to, then Compressed (zipped) folder.

MarkLayer unpacks the zip once, on upload, and serves every file at its own path. That is what keeps relative URLs working: a stylesheet at `css/site.css` or an image at `../img/logo.png` resolves exactly as it did on your disk. A link from `index.html` to `pricing.html` opens the pricing page in the same review, and its comments stay with it.

To choose which page opens first, it looks in this order:

1. `index.html` (or `index.htm`) at the top of the zip.
2. The only HTML page at the top, if there is just one.
3. The `index.html` nearest the top.
4. The only HTML page anywhere in the zip.

A zip whose contents all sit inside one folder, which is what compressing a folder produces, is treated as if that folder were the top. If the zip holds no HTML page at all, the upload is refused and says so.

| Limit | Value |
| --- | --- |
| Single HTML file | 5MB |
| Zip as uploaded | 10MB |
| Everything inside it, unpacked | 20MB |
| Any one HTML page inside it | 5MB |
| Any other file inside it | 10MB |
| Files kept | 200 |

These limits fit a design prototype with its assets. A full site export with every product photo will usually go over them.

## Claude artifacts: export the file, then upload it

Claude artifacts are where a lot of HTML prototypes now start, and they come with a sharing problem of their own.

A claude.ai link opens only inside Claude, because every claude.ai page is part of a signed-in app. Paste one into MarkLayer and it tells you to save the artifact as a file instead, since all it would ever load is Claude's own screen.

So export it. Anthropic's [artifacts help page](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them) lists the formats under Export: designs go out "as a .zip, PDF, PowerPoint, or standalone HTML", and artifacts made in a chat before 16 September 2026 have controls at the top of the artifact panel to "view the code, copy the content, or download it". Take the standalone HTML or the zip and upload it as above.

Why not send Claude's own share link? You can, and for showing someone a finished artifact it is fine. For collecting feedback it falls short. Anthropic's [sharing documentation](https://support.claude.com/en/articles/9547008) says people who open an artifact shared with anyone who has the link "can't see or add comments". Comments are for people you invite by email, and they are switched off on any artifact that is also shared by link. In MarkLayer, anyone who opens the link can comment.

Exporting also fixes the version. The page reviewers comment on is the one you uploaded, so a later edit in Claude doesn't move the page out from under their comments. Upload the new version when you want a second round.

## What works on an uploaded page

An HTML upload is a real web page, so it gets everything a live website gets. A PDF gets less, because it has no elements to point at.

- **Every annotation tool.** Pen, arrows, shapes, text, area capture, highlights and pinned comments, plus the element inspector, multi-select and measure.
- **Comments that stick to elements.** A comment binds to the element you clicked, by CSS selector with a text fallback, so it stays on the right button at a different window width.
- **The page runs.** Scripts execute, so menus open, tabs switch and forms respond while people review.
- **Device widths.** Preview the page at desktop, tablet or mobile width from the same link.
- **Handoff to code.** The inspector copies an element's selector, computed styles and a prompt ready for an AI coding agent. Every comment and reply exports as Markdown, and an agent can read and resolve comments over [MCP](/guides/claude-code-visual-feedback).

## What you give up

Worth knowing before you pick this route:

There is no annotated file to download. That option exists for uploaded PDFs and images, which can be flattened into a picture. A running page can't, so the output is the link and the Markdown export.

The page is public to whoever has the link. It is kept out of search engines, but there is no password, so a page with API keys or customer data in it doesn't belong here.

A zip keeps only files a web page normally loads. A `.psd`, a `.sketch` file or a `README.md` inside it is quietly left out.

Uploads are deleted 90 days after the link was last opened. Every visit resets that clock.

Drawing, the inspector and measure need a mouse or trackpad, so those are desktop only. A share link opened on a phone can still read the threads and leave a comment.

## Same flow for PDFs, images and live sites

An HTML upload is one of four ways in. A page already online opens by its URL, as in [how to annotate a website](/guides/how-to-annotate-a-website). A [PDF](/guides/how-to-annotate-a-pdf) or an [image](/guides/how-to-annotate-an-image) goes through the same upload and the same share link.
