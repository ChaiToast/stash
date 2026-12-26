/** Set by build.mjs. True in the Chrome Web Store version, which keeps the library in the browser. */
declare const STORE: boolean;
/** Set by build.mjs. True for the version that is a web page, with nothing to install. It is a STORE version too. */
declare const WEB: boolean;
/** Where that web page is. */
declare const APP: string;
/** Goes up when an old STASH button can no longer talk to the page. */
declare const BUTTON: number;
