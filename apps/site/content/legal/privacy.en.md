# Privacy Policy

Last updated: 9 December 2026

This policy explains what data Iconavo processes, why, for how long and who helps us process it. It covers the site iconavo.dev, accounts, the API, the icon files, the MCP server for AI assistants and the Iconavo npm packages.

## Who is responsible

Iconavo is run by Konstantin Yanakhmetov, a private individual, who is responsible for your data (the controller). Write to [support@iconavo.dev](mailto:support@iconavo.dev) with any question about your data.

We don’t sell data, don’t show ads and don’t build profiles of people.

## Without an account

### Pages, icon files and the API

The site is hosted by Vercel. Icon files, the API and the MCP server run on Cloudflare; the second host for icon files is Bunny. To deliver what you open, these providers process the technical data of each request, such as your IP address and browser. Our own code doesn’t log requests or IP addresses. To stop abuse, the API and the MCP server count requests from each IP address for a minute; we don’t store the addresses.

### Search

When you search, the text of your query goes to our API. To find icons, it is processed by Meilisearch, our search service, and, to understand the meaning of the query, by Polza AI with a Google text model. Only the text is sent, without your IP address or anything else that identifies you. Searches that AI assistants make through our MCP server go the same way. Please don’t type personal information into the search field.

### Statistics

We count how Iconavo is used with our own statistics, without cookies, without identifiers and without IP addresses. We record:

- page views — only the section of the site, such as “search” or “icon set”, without the address;
- searches — the query text in lowercase, the number of results, filters, which result you opened and whether you copied or downloaded an icon;
- copies and downloads — the format and the icon;
- which icon you opened and from where, and style changes;
- the country as a two-letter code that Cloudflare determines from the connection, and the time rounded to the hour.

If your browser sends Global Privacy Control or Do Not Track, nothing is recorded. Individual records are kept for 30 days, then only daily totals remain — numbers without query texts.

### In your browser

The site keeps your settings in your browser’s storage: the theme, the grid view, the contents of your backpack, the code formats you chose, your last eight searches (shown on the empty search page), when you last opened Subscribed (to mark new updates), and a mark that you have logged in on this browser. They stay on your device and aren’t sent to us — except the backpack while you’re logged in: then it is also kept in your account.

## With an account

### Your account

When you register, we store your email address. Then, as you use your account:

- your name and profile photo, if you add them; when you replace or remove a photo, the previous one is kept for 10 minutes so you can undo it;
- your password, only as a hash (scrypt), if you set one;
- the language for our emails, English or Russian;
- your email settings: update summaries and product news — news only if you turn it on;
- the icons in your backpack, so that it is the same on all your devices; when you log out, the backpack leaves that browser and stays in your account;
- the icon sets you follow and when you subscribed, to show their updates in Subscribed;
- for the weekly email: the week of the last email and a random key for its unsubscribe link;
- the dates the account was created and changed.

Account data is stored in the European Union: in a Cloudflare database and file storage restricted to the EU.

### Google user data

If you sign in with Google or connect Google in My account, Google shares with us:

- your name and email address — to create your Iconavo account, sign you in and send you codes and the emails you chose;
- your Google account ID — to recognize you the next time you sign in with Google;
- your profile photo — we copy it once, when you first sign in, to show it in your account, and don’t keep a link to Google.

We don’t keep Google’s access tokens: Google sends them at sign-in, and we don’t store them. We don’t use your Google data for advertising or to train AI models, don’t sell it and don’t share it with anyone except the services listed below that run Iconavo for us. It is stored with your account until you delete it. To stop signing in with Google, disconnect it in My account or remove Iconavo in your Google Account: Security → Your connections to third-party apps & services.

Iconavo’s use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

### Sessions and security

- After you log in, account.iconavo.dev sets a cookie that keeps you logged in for 30 days after your last visit. With each session we store the IP address and browser it was opened from, to protect your account.
- Codes from our emails have 6 digits, are stored only as a hash and expire after 10 minutes.
- To stop password guessing, we count failed log-in attempts for 15 minutes under a fingerprint of the email address, not the address itself.
- The number of requests from one IP address is counted for a minute to stop abuse; we don’t store the address.
- On registration, password reset and after three failed log-in attempts, Cloudflare Turnstile checks that you are a person, not a bot. Cloudflare processes signals from your browser for this under the [Turnstile Privacy Addendum](https://www.cloudflare.com/turnstile-privacy-policy/).

### Feedback

When you report a bug, request icons or features or leave a review, we store what you send: the text, the page address, your browser and system (for example, “Chrome 131 · Windows”), the screenshot, the rating or the icon set, together with your account. The message also goes by email to support@iconavo.dev, which forwards it to our mailbox hosted by Google; copies stay there until we delete them.

### Emails

We send emails from support@iconavo.dev through Cloudflare Email Service: codes, notices when your email address or password changes, and the emails in your settings. If you follow icon sets, every Monday we email what changed in them during the past week. This email is on by default; you can turn it off in My account or with one click — the link at the bottom of the email or your mail app’s Unsubscribe button. Your subscriptions stay. Replies to support@iconavo.dev reach the same mailbox hosted by Google.

## How long we keep data

| Data | How long |
|---|---|
| Codes from our emails | 10 minutes |
| Registration that wasn’t confirmed | 1 day |
| Session with its IP address and browser | until you log out, or 30 days after your last visit |
| Previous profile photo | 10 minutes |
| Feedback and screenshots | 1 year, or until you delete your account |
| Account | until you delete it |
| Individual statistics records | 30 days; daily totals without query texts are kept |

When you delete your account in [My account](/account), we delete everything at once: your profile, photo, backpack, subscriptions, sessions, feedback and screenshots. The database keeps automatic recovery points for up to 30 days, after which deleted data is gone for good. Copies of your feedback emails stay in our mailbox until we delete them; write to us, and we will.

## Why we process data

- To provide your account and the features you ask for — the contract between us.
- To keep Iconavo secure, prevent abuse and count statistics without identifying anyone — our legitimate interests.
- To send product news — your consent, which you can withdraw at any time in My account.

## Who processes data for us

| Provider | What for |
|---|---|
| Cloudflare | the API, icon files, the MCP server, the account service with its database and files, emails, Turnstile and statistics |
| Vercel | hosting the site |
| Bunny | the second host for icon files |
| Meilisearch | the search service: the icon catalog and search queries |
| Polza AI | turning the text of search queries into data for search by meaning, with a Google model |
| Google | sign-in with Google, if you use it; our mailbox for support@iconavo.dev; the text model behind search by meaning, through Polza AI |

Some of these providers are based outside the European Union, for example in the United States. Data reaches them under the safeguards they offer, such as the EU standard contractual clauses or the EU–US Data Privacy Framework.

## Cookies

The site iconavo.dev doesn’t set cookies, and our statistics don’t use them. account.iconavo.dev sets two cookies, both needed for your account to work: the session cookie, which keeps you logged in, and, while you sign in with Google or connect it, a security cookie that protects this step and is deleted within 5 minutes. That’s why we don’t ask for consent and don’t show a cookie banner.

## Your rights

You can:

- see and correct your data in [My account](/account);
- delete your account there at any time;
- get a copy of your data or ask us to restrict processing — write to us;
- object to processing based on our legitimate interests;
- withdraw your consent to product news in My account;
- complain to the data protection authority of your country.

Write to [support@iconavo.dev](mailto:support@iconavo.dev) from the address of your account. We answer within a month.

## Children

Iconavo accounts are not meant for children under 16.

## Changes

When this policy changes, the date at the top changes too. If you have an account, we will email you about important changes before they apply.

This policy is available in English and Russian. If the two differ, the English version applies.
