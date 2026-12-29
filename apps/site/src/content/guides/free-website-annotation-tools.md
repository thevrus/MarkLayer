---
order: 5
title: "Free Website Annotation Tools: 12 Checked, 3 Truly Free"
description: "Free website annotation tools compared: 3 are free with no cap, others cap a free tier or only offer a trial. Prices checked December 2026."
h1: "The best free website annotation tools in 2026, audited"
nav: "Free annotation tools"
intro: "Three website annotation tools are free with no cap and no trial clock: MarkLayer, Hypothesis and AnnotateWeb. Everything else marketed as free caps a canvas, a seat or a monthly count, or turns out to be a trial. Each limit below was read off the vendor's own pricing or help page on 2 December 2026. Two entries changed since the September check: Volley and Usersnap are now listed as trial-only."
bottomLine: "Three tools are free with no cap and no trial clock: MarkLayer (no account and no seat cap; an unclaimed link idles out after 90 days), Hypothesis (free for personal use, but text only and an account is required; its paid plans are for institutions and businesses) and AnnotateWeb (deletes work after 2 minutes idle). Pastel, Superflow and Jam have a capped free tier sitting in front of a paid plan. Markup.io, BugHerd, Marker.io, Feedbucket, Usersnap and Volley have no permanent free plan, only a trial."
published: 2026-08-15
modified: 2026-12-28
faq:
  - q: "What is the best completely free website annotation tool?"
    a: "MarkLayer has no paid tier and no feature gate: any page, no seat limit, drawing tools, threaded comments, live cursors and share links, with no account required to create or view one. An optional free account, added in 0.8.0, lets you manage your own links later, but it's a convenience, not a requirement. One link holds up to 50 pages, and the code is open source on GitHub."
  - q: "Which annotation tools stopped being free entirely?"
    a: "Markup.io is the clear case: it discontinued its free tier in 2025, and Pro starts at $79 a month as of December 2026 on markup.io's own pricing page, with only a 14-day trial ahead of it. BugHerd, Marker.io and Feedbucket never had a free tier to lose in the first place; each has only ever sold a trial."
  - q: "Are the free tiers of paid tools usable for real work?"
    a: "For evaluation, yes. For ongoing work, usually not: a one-canvas or one-project allowance runs out the moment a second live project shows up, and the tool-by-tool section above has the exact ceiling for each. Jam's free plan is the roomiest of the capped ones, at 30 jams a month across 5 creator seats. Read the limit that matters for your own workflow before you commit a client to a tool."
  - q: "Do any of these free tools connect to an AI coding agent?"
    a: "MarkLayer does, with no account or plan needed: marklayer-mcp is free on npm. Marker.io and BugHerd include theirs in every paid plan, but neither has a permanent free tier, only a trial. Superflow's free Starter plan lists its MCP as read-only. Jam has a free plan and an MCP server, and its docs don't say whether the free tier gets the MCP."
  - q: "Is open source relevant here?"
    a: "It is the difference between free today and free by license. MarkLayer and Hypothesis publish their code, so a price change on the hosted version can't take the tool away the way Markup.io's free tier went. stagewise is open source too (AGPLv3), but it has become an IDE for coding agents and is no longer in this comparison."
---
## The audit

Checked against each vendor's own pricing or help page, 2 December 2026. Free tools first, then the tools where free now means a trial.

| Tool | Free forever? | What free includes | The catch |
| --- | --- | --- | --- |
| **MarkLayer** | Yes | Any page, no seat limit, drawing, comments, live cursors, MCP for AI agents, up to 50 pages per share link | No feature gate. An unclaimed link expires 90 days after its last view; claiming it removes that clock |
| **Hypothesis** | Yes | Text annotation and private groups, free for personal use | Text only, and annotating requires a free account plus its extension or bookmarklet |
| **AnnotateWeb** | Yes | Visual annotation on a pasted URL, no account on either side | Work deletes after 2 minutes of inactivity |
| **Pastel** | Limited | 1 user, 1 active canvas, unlimited guest reviewers | A second canvas needs Pro, $29 to $35 a month |
| **Superflow** | Limited | Starter, labelled "$0 forever": 1 seat, 1 review project, unlimited guest reviewers | A second seat or project needs Growth, $24 to $29 a seat per month |
| **Jam** | Limited | 5 creator seats, 30 jams a month, unlimited viewer seats | Built for engineering bug reports, not design review |
| **Markup.io** | No | 14-day trial | Free tier discontinued in 2025; Pro is $79/month |
| **BugHerd** | No | Trial, length not published | From $42 to $50/month for 5 members |
| **Marker.io** | No | 15-day trial, no card required | From $39 to $59/month |
| **Feedbucket** | No | 14-day trial, no card required | $49/month, 20% less billed yearly |
| **Usersnap** | No | Free trial; its length isn't on the pricing page | Starter is €49/month for 2 seats and 2 projects |
| **Volley** | No | 7-day trial of Pro, no card required | No free plan is listed any more; Pro is $23 to $29/month |

## What happens when pricing changes

Markup.io's 2025 change is the cautionary tale. Teams that had built client workflows on its free tier were left facing a $79-a-month bill.

A tool that is free by open-source license can't strand you the same way, because if the hosted version ever changed its terms, the code would still be there to run. That is the case for MarkLayer and Hypothesis; the [open-source annotation tools guide](/guides/open-source-website-annotation-tools) covers licenses and self-hosting for both, plus the open-source bug reporters.

## The fine print, tool by tool

Pastel's Free plan is one canvas and one user (usepastel.com/plans, checked 2 December 2026). Guest reviewers comment without an account and archived canvases stay reachable, but the moment a second live project shows up, Pro starts at $35 a month billed monthly or $29 billed annually. The head-to-head is at [MarkLayer vs Pastel](/vs/pastel), and the shortlist at [free Pastel alternatives](/alternatives/pastel).

Superflow's Starter plan is labelled "$0 forever" and sized for one site: 1 team seat, 1 review project, unlimited guest reviewers, and 10 AI page credits, one per page scanned (usesuperflow.ai/pricing, checked 28 December 2026). A second seat means Growth, at $29 a seat per month or $24 billed yearly.

Jam's free tier is usable, if narrow: 5 creator seats, 30 jams a month, 5 recording links a month and a 5-minute cap per recording (jam.dev/pricing). It records console logs and network requests automatically, which no other free tier in the table does. [MarkLayer vs Jam](/vs/jam) covers what that trade looks like.

stagewise was the thirteenth tool here until this check, and I've taken it out. Its repository is still open source under AGPLv3, but the project now describes itself as "a next-gen agent orchestrator for software engineers", an IDE for coding agents. The pricing page I read in September returns a 404, and the README doesn't mention a toolbar. The older comparison is at [MarkLayer vs stagewise](/vs/stagewise).

I've reclassified Usersnap as trial-only. Its pricing page offers a "Free trial, plus 1 free month of Premium", and asks you to set up 2 channels and collect your first 20 feedback items "to earn Premium plan access". Starter reads €49 a month for 2 seats and 2 projects (usersnap.com/pricing, 2 December 2026, as served to me; the page doesn't say whether that is the monthly or yearly rate).

Volley is trial-only too. This page listed a free Basic plan for it in September, and I can't find one on meetvolley.com today: it shows a 7-day trial of Pro, no card needed, and no free plan. Pro is $29 a month or $23 billed yearly, for 25 projects and 10 team members, and guests who leave feedback through a link are not counted. If the trial ends without a subscription, Volley's FAQ says the account is locked and its projects archived, with nothing deleted.

## Does the reviewer need an account, or an extension?

Mostly, the account now sits with whoever runs the review. MarkLayer and AnnotateWeb are the two exceptions where nobody signs up on either side. Pastel, Superflow and the paid tools keep the account on the review-runner's side and let a guest comment through a link. Jam doesn't publish whether a viewer needs an account to open a recording link. Hypothesis is the outlier: annotating needs a free account plus its browser extension or a bookmarklet, though reading annotations doesn't.

Extensions split the same way. MarkLayer and AnnotateWeb share links open in a plain browser. For a staging site a client opens by link, [staging feedback without an extension](/for/staging-feedback-no-extension) walks through that setup.

## How long free-tier work lasts

Retention is the fact vendors publish least. [AnnotateWeb](/alternatives/annotateweb) deletes work after 2 minutes of inactivity, and says so on its homepage. MarkLayer deletes an unclaimed link 90 days after the last time anyone opened it; that is `RETENTION_DAYS = 90` in the open-source repository, and claiming the link with the free account takes it off that clock.

Pastel's help docs describe canvases staying until someone deletes them. Hypothesis, Superflow and Jam publish no retention period for free accounts, which is worth knowing before you build a review cycle on one. Volley says a lapsed trial's projects are archived, not deleted, and its review links show the canvas as unavailable until someone subscribes.

## Does the free tier reach an AI coding agent?

For MarkLayer, yes, with no paywall in between. marklayer-mcp is free on npm (the [MCP docs](/mcp) show the setup) and lets an agent watch a room live, acknowledge or resolve a comment with a summary, dismiss with a reason, reply, read a page's structure before anyone has annotated it, and suggest an exact text edit shown as a diff. People see every status change as it happens, and the agent can't mark anything approved.

Superflow is the one other free tier that reaches an agent: its pricing page lists MCP for Claude, Cursor and Claude Code as "Read" on the free Starter plan and full on paid plans (2 December 2026).

Several paid tools ship one too. I last checked these on 24 September 2026, except Usersnap. [Marker.io's MCP](/vs/marker-io) reads a report's screenshots, console and network logs, and its tools can update an issue's status and post a comment; it comes with every paid plan, but there is no free plan under it. BugHerd's is still labelled beta and can mark a task done or post an update, again once you're a customer. Jam's docs list 31 MCP tools without saying which plan includes them. Usersnap's pricing page lists an MCP connection on every plan as of 2 December.

## What changed since September

Four entries moved between the 24 September and 2 December 2026 checks. Volley is now listed as trial-only, because its site shows a 7-day trial of Pro and no free plan. Usersnap is listed as trial-only too, and its Starter price reads €49. Superflow's free tier is described as a Starter plan with 1 seat and 1 project, with no AI-credit wording on its pricing page; when I looked again on 28 December, the page listed 10 AI page credits. stagewise is out of the table.

Pastel, Jam, BugHerd, Marker.io, Feedbucket, Hypothesis and AnnotateWeb read the same as they did in September. So does Markup.io's $79 entry price, covered in [MarkLayer vs Markup.io](/vs/markup-io).

## When the free tier is not enough

If you need console logs, network requests or screen recording on every report, none of the free-forever tools provide them, MarkLayer included. Jam's capped free tier records console and network data, and Marker.io's paid plans do too. If you need two-way sync so a closed ticket closes the comment, nothing free here offers it; MarkLayer files into Linear, GitHub, Jira or Trello one way only. And if a review sits idle for 90 days on an unclaimed MarkLayer link, the link is deleted. Claiming it with the free account takes it off that clock.

For paid pricing across twenty-one tools in this category (the cheapest plan starts at $8 a month), see [website feedback tools compared](/guides/website-feedback-tools). If a BugHerd trial runs out before your project does, [free BugHerd alternatives](/alternatives/bugherd) lists what to try next.

I make MarkLayer, so here is what it doesn't do. No console or network capture. No two-way tracker sync. An idle deletion clock on any link nobody claims, and no way to recover a lost link you never claimed. Drawing is desktop only; a phone reads and comments. Its free plan is the right answer in a fairly narrow case: a live page, a reviewer you don't want to push through a sign-up, and a site you can't add a script to. For automatic bug context or a two-way tracker, one of the paid tools above fits better.
