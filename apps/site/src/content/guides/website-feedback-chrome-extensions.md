---
order: 13
title: "Website Feedback Chrome Extensions: 11 Compared (2026)"
description: "The Chrome extensions from Markup.io, Jam, BugHerd, Marker.io, Userback and six more: user counts, who has to install each one, and what works without paying."
h1: "Website feedback Chrome extensions, compared"
nav: "Chrome extensions compared"
intro: "Eleven website feedback and bug reporting tools publish a Chrome extension, and the listings look alike. The useful differences are three. Is the extension the product, or a fallback for pages the main product cannot reach? Does your client have to install it too? And does it do anything before you pay? Jam has the largest install base at 200,000 users, followed by BugHerd at 80,000 and Marker.io at 30,000. I build MarkLayer, which is on this list with 877 users, so read its row with that in mind. Figures were read from the Chrome Web Store and each vendor's documentation on 27 November 2026."
bottomLine: "Jam's extension is the product and is free for 30 recordings a month. For BugHerd, Marker.io, Userback, Usersnap and Ybug the extension is the no-code alternative to a script on your site, and the vendors themselves steer clients toward the script. Markup.io's adds a screenshot to every comment and needs a paid plan. Pastel's and Ruttl's exist for pages behind a VPN or a login. MarkLayer's is free with no account and is only needed for pages its web app cannot load."
published: 2026-11-27
modified: 2026-11-27
faq:
  - q: "Does Markup.io have a Chrome extension?"
    a: "Yes, MarkUp For Chrome, published by Ceros, with 20,000 users and a 4.1 rating on the Chrome Web Store on 27 November 2026. It lets you start a MarkUp from any page and takes a screenshot each time a comment is left. Its listing states that MarkUp is a paid tool with a free trial that requires a card. Markup.io names no extension for Firefox, Safari or Edge."
  - q: "Is the Jam Chrome extension free?"
    a: "Yes, within limits. Jam's free plan allows 30 Jams a month, recordings up to five minutes and five creator seats. The Team plan is $14 per creator per month billed yearly. People who only view a Jam do not need the extension or an account."
  - q: "Do my clients have to install the extension?"
    a: "It depends on the tool. With BugHerd, clients need the extension unless your site carries BugHerd's script. With Marker.io, every extension user needs an account and project access. With Pastel, every team member and client needs it for sites behind a VPN or firewall. Jam's Recording Links, Atarim's shared links and MarkLayer's share links let the other person respond with nothing installed, as long as the page is publicly reachable."
  - q: "Which website feedback extension works in Firefox?"
    a: "Per each vendor's documentation: BugHerd (Chrome, Edge, Firefox and Safari), Marker.io, Userback and Ybug (Chrome, Firefox and Edge) and Usersnap (Chrome and Firefox). Jam states that Firefox is not supported. Markup.io, Pastel and Atarim document Chrome or Chromium only, and MarkLayer is published for Chrome only."
  - q: "Do these extensions capture console logs?"
    a: "Jam does, along with network requests and user actions. Ybug says every extension report includes console logs and network data. Marker.io's and Userback's documentation says the opposite about their own extensions: console logs, network requests and session replay need the script on the site. MarkLayer captures none; it records the element's selector and styles."
  - q: "Are these extensions safe to install?"
    a: "All of them need permission to read and change data on the sites you visit, because that is how an extension draws on a page or takes a screenshot. Marker.io and Atarim say so in their help centres. Install one from the vendor's own Chrome Web Store listing, check the publisher name, and remove it when the project ends."
---

## Ten of the eleven, by install base

Chrome Web Store listings, read 27 November 2026:

| Extension | Users | Rating | Last updated | Other browsers |
| --- | --- | --- | --- | --- |
| [Jam](https://chromewebstore.google.com/detail/jam/iohjgamcilhbgmhbnllfolmkmmekfmci) | 200,000 | 4.3 (292) | Nov 2026 | Other Chromium browsers; no Firefox |
| [BugHerd](https://chromewebstore.google.com/detail/bugherd-visual-feedback-b/popigpemobhbfkhnnkllkjgkaabedgpb) | 80,000 | 4.2 (46) | Nov 2026 | Edge, Firefox, Safari |
| [Marker.io](https://chromewebstore.google.com/detail/markerio-visual-bug-repor/jofhoojcehdmaiibilpcoofpdbbddkkl) | 30,000 | 4.2 (171) | May 2026 | Firefox, Edge |
| [MarkUp For Chrome](https://chromewebstore.google.com/detail/markup-for-chrome/llbkdcpbiogplgmefnkbgcdfiopfphbc) | 20,000 | 4.1 (35) | Nov 2026 | None documented |
| [Usersnap](https://chromewebstore.google.com/detail/usersnap-capture-visual-f/khehmhbaabkepkojebhcpjifcmojdmgd) | 6,000 | 4.7 (34) | Nov 2026 | Firefox |
| [Userback](https://chromewebstore.google.com/detail/userback-visual-feedback/mpodoaaiifocfbchaphabldebijoilgp) | 4,000 | 4.7 (37) | Oct 2026 | Firefox, Edge |
| [Pastel](https://chromewebstore.google.com/detail/pastel/pogpefpnemelncamdkcigobcdilekfpk) | 2,000 | 5.0 (3) | Oct 2026 | None documented |
| [Atarim](https://chromewebstore.google.com/detail/ekpmbeilnaahlccpgjchjjoonecikehf) | 1,000 | 5.0 (5) | Aug 2026 | Chromium only |
| [MarkLayer](https://chromewebstore.google.com/detail/marklayer/fnfobegjifomgobgilaemihpcpidjamc) | 877 | 4.5 (12) | Oct 2026 | None published |
| [Ybug](https://chromewebstore.google.com/detail/ejgicblnpmmjckfnhkpkbkbelpkoihch) | 742 | 5.0 (1) | Jun 2024 | Firefox, Edge |

Ruttl also publishes a Chrome extension. Its listing would not load when I checked, so it has no row; its section below relies on Ruttl's own blog.

Install counts measure the vendor's reach more than the extension's quality. For most of these tools the extension is a side door, and the main entrance is a script on the site.

## What a feedback extension is actually for

There are three ways to put comments on a live web page. A script on the site, which only the site's owner can add. A proxy, where the tool loads the page inside its own tab. Or an extension, which draws on the page in your browser.

The extension is the only one of the three that works on a page you do not own and cannot expose: a client's admin panel, a staging site behind a password, a localhost server, a competitor's site. The cost is that somebody has to install it, and the question for each tool is who.

## Who has to install it, and what it needs

| Extension | Who installs | Account needed | Works without paying |
| --- | --- | --- | --- |
| Jam | The person recording | Yes | Yes: 30 Jams a month, 5-minute recordings |
| BugHerd | Members, and clients if the site has no script | Yes for members | No: 7-day trial |
| Marker.io | Every user | Yes, plus project access | No: 15-day trial |
| MarkUp For Chrome | The person creating the MarkUp | Yes | No: trial, card required per the listing |
| Usersnap | The person reporting | Team login, or a project API key | No free plan listed |
| Userback | The person reporting | Workspace login, or an Extension Key | Yes: 2 seats, 2 sites, feedback kept 7 days |
| Pastel | Everyone, clients included, for VPN or firewalled sites | Yes for the team | Pastel has a free plan (1 user, 1 canvas); it does not say which plans include the extension |
| Atarim | The internal team only | Yes | Free plan: 1 site, 200 one-time credits |
| MarkLayer | Whoever needs to reach a page the web app cannot | No | Yes, entirely |
| Ybug | The person reporting | Yes | Free plan: 1 project, 1 member |

## Tool by tool

### Jam Chrome extension

For Jam the extension is the product. You click it, record the screen or take a screenshot, and the Jam that comes out carries what the listing calls "console logs, network requests, user actions, device details". It is a bug report for a developer, not a comment thread for a client.

Jam runs on Chromium browsers: Chrome, Edge, Arc, Brave and Opera. Its documentation says "Firefox is not supported", and Safari is covered through a separate Mac app. If the person with the bug is a customer, Jam's Recording Links let them record with "no browser extension, no account, no downloads required"; the free plan includes five a month.

### BugHerd Chrome extension

BugHerd installs two ways: a JavaScript snippet on the site, or the extension. Its setup guide is direct about the trade. The snippet "allows anyone to use BugHerd immediately". The extension "requires all users, especially non-technical team members, to also install the extension", and "members and clients also need the browser extension".

So the BugHerd extension is the route for sites you cannot add a script to. If you can, use the snippet, and your client installs nothing. BugHerd is the only tool here that documents a Safari extension alongside Chrome, Edge and Firefox. There is no free plan; plans start at $50 a month.

### Marker.io Chrome extension

Marker.io's extension reports issues "without needing to install any additional code on your website": capture, annotate, fill in the form, and the ticket lands in your tracker. Its help centre lists what you give up against the widget. Session replays, console logs and network requests need the widget on the site. The extension is desktop only, and each person must have a Marker.io account, be added to the project and install it.

That makes it a tool for your own QA team on sites you do not control. Plans start at $59 a month, or $39 billed yearly, after a 15-day trial.

### Markup.io Chrome extension

MarkUp For Chrome lets you start a MarkUp from the page you are on. Its main job, per Ceros's help centre, is that it "immediately takes a screenshot of your Website MarkUp every time a comment or pin is left", which keeps a record of what the page looked like when the comment was made. Markup.io works in other browsers without it and recommends Chrome for that reason.

The listing is plain about cost: "MarkUp is a paid tool with a free trial (card required)." Pro starts at $79 a month. Reviewers can leave feedback from a shared link without an account. If the price is the reason you are looking at extensions, see [the Markup.io price change](/guides/markup-io-pricing).

### Userback Chrome extension

Userback's listing describes screenshots, annotations and video recording with voice. Its support docs narrow that: "The extension doesn't support session replay, console logs, network requests, event tracking, or the JavaScript SDK." Those need the widget. Userback calls the extension "a good fit for internal teams or for testing complex apps".

One useful detail: an Extension Key lets someone submit feedback without becoming a full workspace member. The free plan covers two seats and two sites, with feedback viewable for seven days.

### Usersnap Chrome extension

Usersnap's extension sends feedback from sites that do not have its widget. You sign in as a team member, or paste a project API key and submit anonymously with no user account. It supports Chrome and Firefox only, and its docs note that screen recording is limited. Usersnap lists no free plan; Starter is €49 a month.

### Pastel Chrome extension

Pastel does not need an extension for a public site. Its extension exists for one case, which the help centre describes as "an alternative way of creating and accessing canvases for websites behind VPNs or firewalls". The catch is in the next line: "ensure that all team members and clients who require access to a canvas have also installed the Pastel Chrome extension."

### Atarim Chrome extension

Atarim's extension is for the internal team, who need an Atarim login. Its help centre says "clients and stakeholders do not need the extension", and adds the distinction that matters: "Link-based collaboration needs a publicly reachable page; the extension does not." It runs on Chromium browsers from Chrome 116.

### Ybug Chrome extension

Ybug positions its extension for "internal teams, QA testers, and PMs who are auditing sites" and recommends its two-line script for clients. It is the one vendor here that says the extension itself carries developer data: "Every report includes auto-captured console logs and network data." The Chrome listing was last updated in June 2024, the oldest on this page. Ybug has a free plan of one project and one member.

### Ruttl Chrome extension

Ruttl reviews public sites by URL. Its extension adds what that cannot reach: per Ruttl's blog, you "open your web app or logged-in screen in a new tab, click on the extension and add it to the project". I could not load its Chrome Web Store listing on the day I checked, so I am not quoting its install count.

### MarkLayer Chrome extension

This is the one I build. MarkLayer's main flow needs no extension: paste a public URL at marklayer.app, annotate, share a link, and the reviewer opens it in any browser. The extension is for pages the web app cannot load, such as localhost, a staging site behind a password, or an app behind a login. It draws on the page in your own tab, where you are already signed in.

It needs no account and costs nothing. Two limits. A reviewer on a protected page needs the extension too, because the share link holds the annotations and not a copy of the page. And it is published for Chrome only. It captures no console logs or network requests; it records the element's selector and computed styles, which is what a coding agent needs to find the file.

## Three things the listings do not tell you

**The extension is usually the lesser capture.** Marker.io and Userback both document that console logs, network requests and session replay need the script on the site. If developer context is why you are buying, the extension alone will not deliver it on those two.

**"No install for clients" depends on the page being public.** Every tool that promises it is using a script or a proxy. A script on the site still works behind a password. A proxy does not, and without the script the client installs an extension, on Pastel, BugHerd and MarkLayer alike.

**Trials are short and the extension does nothing after them.** BugHerd gives 7 days, Marker.io 15, Markup.io 14 with a card. Jam, Userback, Atarim, Ybug and Pastel have a free plan to fall back to, each with the limits in the table above, and MarkLayer has no paid plan at all.

## Which one to install

- **You report bugs to developers:** Jam. It is free for 30 a month and captures console and network data.
- **Your team files issues on sites you do not own, into Jira or Linear:** Marker.io.
- **You already use BugHerd, Userback, Usersnap or Ybug:** use their extension for sites without the script, and the script everywhere else.
- **You want comments on a page, with nobody signing up:** MarkLayer, and try the web app before the extension, since most pages do not need it.

For how extensions compare with the built-in and no-install routes, see [how to annotate a website](/guides/how-to-annotate-a-website). For prices across the whole category, see [website feedback tools compared](/guides/website-feedback-tools).

## Sources

Chrome Web Store listings are linked in the first table. Vendor documentation, read 27 November 2026:

- Jam: [browser support](https://jam.dev/docs/browser-support), [Recording Links](https://jam.dev/docs/recording-links), [pricing](https://jam.dev/pricing)
- BugHerd: [installing BugHerd](https://support.bugherd.com/en/articles/11467130-chapter-2-installing-bugherd), [sharing with your client](https://support.bugherd.com/en/articles/11468112-chapter-7-sharing-with-your-client)
- Marker.io: [browser extensions](https://help.marker.io/en/articles/6495644-browser-extensions), [extension FAQs](https://help.marker.io/en/articles/6501657-browser-extensions-faqs)
- Markup.io: [Chrome extension](https://educate.ceros.com/en/articles/12463822-markup-io-chrome-extension), [supported browsers](https://educate.ceros.com/en/articles/12464900-what-browsers-does-markup-io-support)
- Userback: [install the browser extension](https://support.userback.io/knowledge/install-the-userback-browser-extension), [pricing](https://www.userback.io/pricing)
- Usersnap: [browser extensions](https://help.usersnap.com/docs/track-browser-extensions)
- Pastel: [Chrome extension](https://help.usepastel.com/en/articles/8168731-pastel-chrome-extension)
- Atarim: [install the Chrome extension](https://atarim.io/help/integrations/install-chrome-extension/)
- Ybug: [browser extension](https://ybug.io/features/browser-extension)
- Ruttl: [web app support](https://www.ruttl.com/blog/web-app)
