---
order: 12
title: "Pastel Pricing in 2026: Free Plan Limits, Pro at $29 to $35"
description: "Pastel's free plan is 1 user and 1 canvas with a 3-day comment window. Pro is $29 to $35 a month for 3 canvases, Team $99 to $119 for 5 users. What each buys."
h1: "Pastel pricing: what each plan costs and where the limits sit"
nav: "Pastel pricing"
intro: "Pastel (usepastel.com) has four plans: Free, Pro at $35 a month or $29 billed yearly, Team at $119 or $99, and Enterprise at $450. The number that decides which one you need is rarely the price. It is the canvas count: one on Free, three on Pro, unlimited from Team. This page lists what each plan includes, read from Pastel's plans page on 27 November 2026, and shows where the same money goes elsewhere. I build MarkLayer, a free tool in this category, and it appears once, near the end."
bottomLine: "Pastel today: a free plan with one user, one active canvas and a 3-day commenting window per canvas; Pro at $29 to $35 a month for two users and three canvases; Team at $99 to $119 for five users, unlimited canvases and the tracker integrations, plus $24 for each extra user; Enterprise at $450 a month. Guests comment free on every plan. Pro suits a freelancer with up to three live reviews at a time. An agency that wants feedback in Jira, Asana or Trello is buying Team."
published: 2026-11-27
modified: 2026-11-27
faq:
  - q: "How much does Pastel cost?"
    a: "Per its plans page on 27 November 2026: Free is $0 for one user and one canvas. Pro is $35 a month, or $29 a month billed as $350 a year, for two users and three canvases. Team is $119 a month, or $99 billed as $1,190 a year, starting at five users with unlimited canvases, and each extra user is $24. Enterprise is $450 a month, billed as $5,400 a year, starting at ten users."
  - q: "Is Pastel free?"
    a: "There is a free plan: one user, one active canvas and unlimited reviewers. Pastel's app site says each canvas on the free plan has a 3-day commenting window, after which nobody can add new comments, though existing ones stay readable. You can archive a canvas to start another."
  - q: "What is a canvas in Pastel?"
    a: "One review of one website or file. Pastel loads a live site through its own proxy and layers comments on top, or takes an upload such as an image, PDF or video. The plans count active canvases, which is why three clients in review at once is the ceiling on Pro."
  - q: "Do reviewers or clients pay, or need an account?"
    a: "No to both. Guests are included on every plan and comment from the link. Pastel asks a reviewer for a name and email, and its FAQ says that does not create an account. Guests can only leave comments and replies."
  - q: "Does Pastel have a free trial?"
    a: "Yes: 14 days of any paid plan, and Pastel's site says no credit card is needed."
  - q: "Which Pastel plan has the Jira, Asana and Trello integrations?"
    a: "Team. The plans page lists Trello, Asana, Jira, ClickUp, Monday and Zapier, plus webhook export, on Team. Free and Pro list CSV export only."
  - q: "Does Pastel work on a password-protected staging site?"
    a: "Pastel's FAQ says staging and password-protected sites work as long as its servers can reach them, and that you can whitelist Pastel's IP addresses when access is restricted. For sites behind a VPN or firewall it has a Chrome extension, and its help centre says every team member and client who needs the canvas must install it too."
---

## Current published pricing

From [Pastel's plans page](https://usepastel.com/plans), 27 November 2026:

| Plan | Monthly | Billed yearly | Users | Canvases | Integrations |
| --- | --- | --- | --- | --- | --- |
| Free | $0 | $0 | 1 | 1 active | CSV export |
| Pro | $35 | $29/month ($350/year) | 2 | 3 | CSV export |
| Team | $119 | $99/month ($1,190/year) | From 5, then $24 each | Unlimited | Trello, Asana, Jira, ClickUp, Monday, Zapier, webhook |
| Enterprise | $450 | $5,400/year | From 10 | Unlimited | As Team |

Guests are included on every plan and do not need an account. The page lists video storage of 100GB on Pro and 500GB on Team. Paid plans come with a 14-day trial and no card.

Pastel's pricing lives at `/plans`. The `/pricing` address returns a 404, which is worth knowing if an older article sent you there.

## The limit that matters is the canvas

A canvas is one review of one site or file. The free plan allows one at a time, and Pastel's app site adds a second limit: "Each canvas you create on the free plan will have a 3 day commenting window." After 72 hours no new comments can be added, though the existing ones stay readable.

So the free plan works for a single short round. One client, one site, feedback inside three days. A second round means archiving the canvas and starting another.

Pro lifts the window and gives you three canvases and a second user. That fits a freelancer or a two-person studio with up to three reviews open at once. A fourth concurrent client is the point where Pro stops working, and the next step is not a small one: Team is $99 to $119.

## Team is where the integrations are

Pro has no tracker integrations. If the reason you want Pastel is that client comments should become Jira issues or Asana tasks, you are pricing Team, and Team starts at five users whether or not you have five people.

The seat math past five is simple. Each extra user is $24, so eight users is three add-ons, $72 a month on top of the base. Guests never count, which keeps the bill tied to your own headcount and not your clients'.

## What the same money buys elsewhere

Checked on each vendor's pricing page, 27 November 2026:

| Tool | Entry paid plan | What it includes |
| --- | --- | --- |
| Pastel Pro | $35/month ($29 yearly) | 2 users, 3 canvases, no tracker integrations |
| BugSmash Starter | $25/month ($19 yearly) | 2 users, 30 active projects, Jira, Linear, Trello, Asana and Slack |
| Huddlekit Pro | $19/month ($16 yearly) | 3 members, unlimited projects, websites only |
| BugHerd Standard | $50/month ($42 yearly) | 5 members, unlimited projects, a built-in task board |
| Markup.io Pro | $79/month | Unlimited users, 50 MarkUps a month, 1 workspace |
| Pastel Team | $119/month ($99 yearly) | 5 users, unlimited canvases, tracker integrations |

Pastel is not the cheap option at either tier. What it sells is the review surface itself: a clean canvas a client understands without instructions, feedback deadlines and reminders, the option to pause commenting, and review of video, PDFs and images next to websites. If those are why you are here, the price is fair. If you came for "comments on a live site, sent to our tracker", BugSmash does that at about a fifth of Team's price.

## If you need no plan at all

Pastel's free plan and [MarkLayer](https://marklayer.app) cover the same basic job: comments pinned on a live site, shared by link, no account for the reviewer. MarkLayer has no canvas count and no commenting window, and the person who starts the review has no account either. An unclaimed link is deleted 90 days after its last activity; a free account stops that clock.

It is narrower than Pastel in every other direction. It does not review video, has no feedback deadlines or branded canvases, and its Jira, Linear and GitHub integrations file an issue one way with nothing syncing back. The [row-by-row comparison](/vs/pastel) and the [full list of Pastel alternatives](/alternatives/pastel) go further.

## Which plan to pick

- **One short review, one client:** Free, and plan around the 3-day window.
- **A freelancer with up to three reviews running:** Pro. Take yearly billing only if you are sure; it saves $70 a year.
- **You need Jira, Asana, Trello or ClickUp:** Team, and budget for five seats.
- **More than three concurrent clients but no integrations:** this is the awkward gap. Pro is too small and Team is priced for a larger shop, so compare BugSmash and Huddlekit before paying $99.

## Sources

Read on 27 November 2026:

- [Pastel plans](https://usepastel.com/plans) and [FAQ](https://usepastel.com/faq)
- [Pastel app site](https://web.usepastel.com/), for the free plan's commenting window
- [Pastel Chrome extension](https://help.usepastel.com/en/articles/8168731-pastel-chrome-extension) and [free trial](https://help.usepastel.com/en/articles/5961595-how-does-the-free-trial-work) help articles
- [BugSmash pricing](https://bugsmash.io/pricing), [Huddlekit pricing](https://huddlekit.com/pricing), [BugHerd pricing](https://bugherd.com/pricing), [Markup.io pricing](https://www.markup.io/pricing/)
