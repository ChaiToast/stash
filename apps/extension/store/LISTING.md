# Chrome Web Store listing

Paste each part into the field with the same name in the
[developer dashboard](https://chrome.google.com/webstore/devconsole).
The name and the short description come from the package.

## Store listing

**Category:** Productivity > Tools (choose the closest one offered)
**Language:** English
**Icon:** `icon128.png` in `apps/extension/icons`
**Screenshots:** `1-library.png` to `5-set-up.png`, in that order. They show the owner's own library. The posts belong to the people who made them.
**Small promo tile:** `promo-440x280.png`
**Homepage URL:** https://chaitoast.github.io/stash/chrome.html
**Support URL:** https://github.com/ChaiToast/stash/issues

**Description**

```text
It's Sunday evening and there's half an onion in the fridge. Somewhere in your Saved folder is the soup you meant to make. You remember the bowl. You don't remember who posted it, and there are hundreds of other posts in there with it.

STASH puts what you saved on Instagram and bookmarked on X into one library you can search, with the picture of each post. Type "lentil" and there's the soup.

HOW IT WORKS

Turn on Instagram, X or both. STASH opens your Saved or Bookmarks page and reads it once from top to bottom while you keep that tab in front. A long list can take a few minutes. Each save is kept as it is found, so nothing is lost if you stop halfway. Press "Finish reading" to get the rest.

After that, save the way you always have, on your phone or your computer. Whenever Chrome is open, STASH looks for new saves every half hour in a background tab.

Your library sorts them into recipes, workouts, books, jobs, places, music, news and more. Every Monday it picks three to come back to, and one of them comes from the older half of your library.

Found something on another site? Press "Save this page" and it goes in the same library.

SHARE YOUR NUMBERS

"120 saved. 3 used." STASH can draw a card with your totals. It shows how many you saved of each kind and none of the posts. Jobs and advice stay off the card until you tick them. You save the picture, copy it or open a post on X with one press. STASH never posts it for you. Your first card brings three more colours with it.

BEFORE YOU TURN IT ON

Instagram and X restrict automated reading of their pages, and could limit an account that uses it. If you'd rather not take that chance, leave both off and use "Save this page" for the things you want to keep.

You need to be signed in to Instagram or X in Chrome. If someone else signs in there, STASH leaves their saves alone and tells you.

STASH sorts by the words in a post. If a post has few words or none, it waits under Unsorted until you move it.

WHERE YOUR SAVES ARE KEPT

In your browser. There's no account to make, and STASH has no server to send them to. You can delete all of it whenever you like.

Removing STASH from Chrome deletes your library too, so save a copy first. The copy is a spreadsheet with the text and links, without the pictures, and STASH can bring it back.

STASH only reads. It never likes, posts, follows or unsaves anything for you.

STASH is an independent project. Instagram, Meta and X did not make it and do not endorse it.
```

## Privacy practices

**Single purpose**

```text
STASH collects the posts and pages a person has chosen to save (Instagram saves, X bookmarks and single pages) into one searchable library kept in their browser.
```

**Permission justifications**

| Permission | Text to paste |
|---|---|
| activeTab | Reads the title, address and text of the open page when the person presses "Save this page". It is used at no other time. |
| alarms | Checks for new saves every half hour, on the sites the person turned on, in a background tab that closes again. |
| scripting | Adds the packaged script that reads the text, links and pictures of saved posts to the person's own Saved or Bookmarks page, and reads the open page when they press "Save this page". |
| storage | Remembers which sites are turned on, when they were last checked, and the settings. |
| unlimitedStorage | The library exists only in this browser. Without this permission Chrome may delete it when the disk is nearly full. |
| Host permissions (optional: www.instagram.com, x.com) | Asked for one site at a time, only when the person presses "Turn on" for it. Needed to open that site's Saved or Bookmarks page and read the saved posts on it. Given back when the site is turned off. |

**Remote code:** No, I am not using remote code.

**Data usage.** Google counts data that never leaves the computer, so tick:

- Website content (text, links and pictures of saved posts, and the text and links of saved pages)
- Personally identifiable information (the username of the signed-in account, kept so that nobody else's saves are read, and the account names of the people who posted)

Then tick all three statements: data is not sold, not used for unrelated purposes, and not used for credit decisions.

**Privacy policy URL:** https://chaitoast.github.io/stash/privacy.html

## Test instructions for the reviewer

```text
No STASH account is needed. The reviewer needs an Instagram or X account with a few saved posts.
1. After installing, a set-up page opens. Press "Agree and turn on for Instagram" and allow access.
2. A tab opens on Instagram. Sign in if asked. STASH goes to the Saved page, scrolls through it once and then opens the library.
3. Without an account: open any article, press the STASH button, then "Save this page", then "Open library".
```
