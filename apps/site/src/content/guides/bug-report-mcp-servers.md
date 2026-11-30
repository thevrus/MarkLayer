---
order: 8
title: "Bug Report MCP Servers Compared: 6 Tools (2026)"
description: "Marker.io, BugHerd, Jam, Usersnap, Pastel and MarkLayer ship MCP servers for AI coding agents; Markup.io documents none. What each agent can read and change."
h1: "MCP servers for bug reports and visual feedback, compared"
nav: "MCP servers for bug reports"
intro: "An MCP server lets an AI coding agent read your bug reports and annotations directly, instead of you pasting screenshots into a chat. When this page was first written in August 2026, most of these servers were read-only. By November 2026 nearly all of them let the agent write back: change a status, post a comment, resolve a thread. So the question has moved from whether the agent can act to what it sees, what it costs to connect, and whether you watch it work."
bottomLine: "All six tools let an agent read feedback over MCP, and all but Usersnap now let it change the feedback itself. Marker.io and Jam expose the richest runtime data: console logs and network requests. BugHerd and Pastel work on tasks and comments. MarkLayer is the only free one with no sign-in: the server is the share link, the agent watches the room live, and it carries the element's selector and component instead of logs. Markup.io has no MCP server on its site as of 27 November 2026."
published: 2026-08-15
modified: 2026-11-27
faq:
  - q: "What is an MCP server for bug tracking?"
    a: "MCP (Model Context Protocol) is the open standard AI assistants use to call external tools. A bug tracker's MCP server exposes its reports as tools an agent can call, so Claude Code or Cursor can pull a bug's details, screenshots, selectors, or logs directly instead of a human copy-pasting them into the chat."
  - q: "Can Claude Code read my bug reports?"
    a: "Yes, if your feedback tool ships an MCP server. Marker.io, BugHerd, Usersnap, Jam, Pastel and MarkLayer all document one as of November 2026. What the agent can do after reading differs by tool."
  - q: "Which bug tracker MCP lets the agent close the loop?"
    a: "Most of them now. Marker.io's agent can change an issue's status, priority and assignee and post comments. BugHerd's can create and update tasks and comment. Pastel's can reply and resolve. Jam's can comment and organise Jams. MarkLayer's can acknowledge, resolve, dismiss, reply, leave its own annotations and suggest text edits, and it watches the room live so reviewers see each status change as it happens. Usersnap's agent cannot edit or delete existing feedback."
  - q: "Does Markup.io have an MCP server?"
    a: "Not that it documents. On 27 November 2026 Markup.io's site and developer hub described a REST API, webhooks and an SDK, with no mention of MCP or AI agents. Checked the same day, Pastel does have one."
  - q: "Does Pastel have an MCP server?"
    a: "Yes. Pastel's help centre documents a hosted MCP server for Claude, ChatGPT, Cursor and other agents. An agent can list canvases and comments, view comment screenshots, reply, resolve or change a comment's status, assign comments and create canvases, limited to what the signed-in user can see. The article does not say which plans include it."
  - q: "Do I need to pay to use these MCP servers?"
    a: "None of the six lists a separate charge for its server, though Pastel does not say which plans include it. The products differ: Marker.io (from $59/month), BugHerd (from $50/month) and Usersnap (from €49/month) have no free plan, Jam and Pastel have free plans, and MarkLayer is entirely free."
---

## What the agent gets, tool by tool

As of 27 November 2026, from each vendor's published documentation:

| Tool | Agent can read | Agent can act | Price floor |
| --- | --- | --- | --- |
| **MarkLayer** | Annotations with CSS selector, text fingerprint, computed styles, detected React/Vue/Svelte component, thread history, and the page itself | Watch live, acknowledge, resolve, dismiss, reply, leave its own comments, suggest text edits | Free |
| **Marker.io** | Issues with screenshots, attachments, console logs, network requests | Update status, priority, type and assignee; post comments | $59/mo ($39 annual); logs need Team at $199 |
| **BugHerd** | Tasks with the client's comment, screenshot or recording, page URL, browser and OS | Create and update tasks, add comments (marked beta on the pricing page) | $50/mo (5 members) |
| **Jam.dev** | A Jam's console logs, network requests, user events, video transcript and frames | Comment, organise Jams and folders, create Recording Links | Free tier |
| **Pastel** | Canvases, comments, comment screenshots and attachments | Reply, resolve or change status, assign, create canvases | Free plan (1 canvas); plan for MCP not stated |
| **Usersnap** | Collected feedback via hosted MCP (OAuth), in public beta | Create opportunities and link feedback to them; cannot edit or delete feedback | €49/mo |

Markup.io is absent because I found no MCP server on its site: its developer hub covers a REST API, webhooks and an SDK only.

Two design decisions separate the field.

**Workspace sign-in vs a link.** Marker.io, BugHerd, Pastel and Usersnap each run one hosted server for the whole workspace, and the agent signs in with OAuth as a user. That gives it every project the user can see. MarkLayer's server is scoped to one share link and needs no sign-in, so there is no account to connect and nothing beyond that one page to reach. The agent is also a participant in the room: it watches for new annotations as they arrive, and the people reviewing see each one flip from open to in progress to resolved.

**Report context vs element context.** Marker.io and Jam attach runtime evidence: console errors, network traces. MarkLayer attaches code-location evidence: the selector, the computed styles, and the framework component behind the annotated element, which is what an agent needs to find the file to edit. BugHerd and Pastel sit between, with screenshots and comments but no logs over MCP. If your bugs are mostly "this JavaScript is failing", runtime logs win. If they are mostly "this element is wrong", element context wins.

## Others that have shipped one

MCP spread across this category during 2026. Each of these vendors also documents a server on its own site, checked 27 November 2026: BugSmash (included from its free plan), Userback, Ruttl, Atarim, Feedbucket (on every paid plan), Ybug (read-only on Basic, read and write from Startup) and Huddlekit (Pro and Team). I found none on zipBoard's site.

## Connecting an agent

Every tool here uses a one-line install. MarkLayer's needs no install at all, because the share link is the server. For Claude Code:

```
claude mcp add --transport http marklayer https://marklayer.app/s/<room-id>/mcp
```

Any client that accepts a remote server URL takes the same address. For clients that only run local servers, the same tools are published on npm as `marklayer-mcp` (`npx -y marklayer-mcp --room <room-id>`). Each MarkLayer share page shows both, with the room id filled in.

For the step-by-step setup, the full tool reference, and troubleshooting the first connection, see [the Claude Code MCP setup guide](/guides/claude-code-visual-feedback).

## Which to pick

Match the tool to the failure mode you report most. Runtime bugs with logs: Marker.io (Team plan, $199) or Jam (free tier). Task-tracked QA with triage: BugHerd. Client review canvases: Pastel. Feedback-program queries: Usersnap. Visual and UI feedback that an agent should fix while reviewers watch: MarkLayer, which is free and needs no account on either end.

## Sources

Read on 27 November 2026:

- [Marker.io MCP integration](https://help.marker.io/en/articles/14034657-mcp-integration-model-context-protocol)
- [BugHerd MCP](https://bugherd.com/feature/mcp) and [getting started](https://support.bugherd.com/en/articles/14835206-getting-started-with-the-bugherd-mcp-server)
- [Jam MCP](https://jam.dev/docs/debug-a-jam/mcp)
- [Pastel MCP server](https://help.usepastel.com/en/articles/16399713-connect-your-ai-agent-to-pastel-mcp-server)
- [Usersnap MCP connector](https://help.usersnap.com/docs/mcp-connector)
- [Markup.io developer hub](https://developer.markup.io/)
