# STASH online: a test

A version nobody has to install. You send a post to STASH's Instagram account, it answers with a
link, and the link opens your sorted library.

This is a test on one computer. It is not connected to Instagram: `/try` stands in for the chat and
the posts in it are made up. It listens on 127.0.0.1 only and has its own database in
`apps/online/data`, apart from the library at home.

```bash
npm run online
```

Then open http://127.0.0.1:3040/try. Sorting uses the Ollama model already on the computer.

## What it does

- Reads messages in the form Instagram sends them, and refuses any that are not signed.
- Keeps people apart. A link in the chat opens one person's library for 7 days, and the browser stays signed in for 90.
- Sorts one save at a time and takes turns between people.
- Lets anyone delete everything they sent.

## What a live version still needs

- A professional Instagram account and a Meta app that has passed Meta's review.
- Hosting with a public HTTPS address, and a cloud model in place of Ollama (`lib/sort.mjs`).
- Sending the replies. They are only stored now.
- A check of what a shared post really contains. Meta's pages disagree on whether the caption is included, and no link to the post is mentioned.
- A way to bring in what people saved before they found STASH.
