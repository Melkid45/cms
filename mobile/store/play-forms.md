# Answers for the Google Play forms (draft, 2026-12-25, nothing sent)

They are statements in the name of Harbstone Digital SIA: Jura says yes before they are saved in the console.

| Form | Answer |
| --- | --- |
| Privacy policy | https://harbstone.app/privacy (published 2026-12-25) |
| Sign in details | Everything needs an account. A separate test client with a demo website for Google's review, to be made on the live CMS |
| Ads | No ads |
| Content rating | Category: utility or communication tool. No violence, sex, drugs, gambling. Users exchange messages (website chat): yes. Shares the position with other users: yes (courier → buyer) |
| Target audience | 18 and over |
| Government app | No |
| Financial features | None. Orders are paid on the website, the app gives no loans, bank or investment services |
| Health | None |
| Trader status | Trader (company), details of the developer account |
| Category | Business |
| Contact | info@harbstone.digital, https://harbstone.app |

## Data safety

Sent encrypted (HTTPS): yes. Deletion on request: yes (`/privacy`, "Delete your account"). Data is not sold and not used for ads.

| Data | Collected | Why | Optional |
| --- | --- | --- | --- |
| Name, email, user id | yes | account | no |
| Phone numbers, addresses of customers | yes | orders | no |
| Precise and approximate position | yes, shared with the buyer of the order | delivery on the map | yes |
| Messages in the app | yes | chat with customers | yes |
| Photos | yes | website and orders | yes |
| Voice recordings | processed for the text only, not kept | voice answers | yes |
| Purchase history (orders of the shop) | yes | orders | no |
| Device id (Firebase address) | yes, when notifications are on | notifications | yes |

To check before sending: whether the app keeps crash logs (it has no crash library now, so "no").

## Position permission

The app has no "all the time" permission. It uses a foreground service of the type location: the console asks for a description and a short video.

Text: "A courier presses a button on one order to start sharing the position. A notification shows it the whole time and has a button to switch it off. The buyer sees the van on a map. It ends by itself when the order is handed over."

Video (about 30 s, on a real phone): open an order on the way, press the button, allow the position, show the notification, lock the screen, open the buyer's page with the map, switch off.
