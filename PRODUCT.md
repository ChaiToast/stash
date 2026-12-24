# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Everyone who saves things online for later, then feels overwhelmed going back through them or forgets they exist: good advice, creator tools, hooks, recipes, job posts, GitHub repos. Most of that saving happens on a phone. (Confirmed by the owner, December 2026.)

## Product Purpose
Save anything from any site, have it sorted, be told what to do first, and have it come back before it is forgotten. Success is using a save, not collecting it.

## Positioning
Sorting runs on a small AI model on the person's own computer. Three saves a week come back, recent job posts first and one forgotten save among them. Claude and other MCP clients can search the library.

## Operating Context
- Phone: saving from a share menu in seconds, one-handed; looking something up while cooking, shopping or applying.
- Computer: importing old saves, a longer look through the library, connecting a phone.
- The engine is a Node process on a Mac, with Ollama for sorting. Without Ollama it sorts by words.

## Capabilities and Constraints
- The library is one SQLite file. There is no account, hosted service or app-store app.
- The computer must be on for sorting and for browsing from a phone. iPhone saves can wait in the person's own iCloud Drive.
- Sorting takes about four seconds a save and gets some wrong. Next steps can be wrong too.
- Saved text is written by strangers and is untrusted.
- No framework and no build step in the engine UI.

## Brand Commitments
The name STASH. No other identity is confirmed.

## Evidence on Hand
Test results in README.md. There are no testimonials, users, press or usage numbers. Never invent them. Example saves must be labelled as examples.

## Product Principles
1. Saving takes one action and never makes the person file anything.
2. Bring things back; do not make people go through a pile.
3. Say plainly what stays private, what does not, and what can fail.
4. The phone is the first place people save, so it is not a reduced version.

## Accessibility & Inclusion
Inferred, not confirmed by the owner: WCAG 2.2 AA, 44px touch targets, reduced motion, screen reader labels.
