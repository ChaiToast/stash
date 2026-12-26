/** Another site could put this page in a frame and trick someone into pressing Delete. Then it stays empty. */
if (top !== self) {
  document.body.replaceChildren();
  throw new Error("STASH does not open inside another page.");
}
export {};
