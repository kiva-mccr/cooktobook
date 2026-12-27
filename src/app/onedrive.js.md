# onedrive.js

Keeps the recipes in an Excel file in the user's own OneDrive. What each function must do is in services.js.

## Rules and pitfalls

- The client id is public by design. There is no secret, and none may be added.
- Only personal Microsoft accounts. For one of work or school, an administrator often has to allow each app first.
- Microsoft lets a web page in for 24 hours, counted from the sign-in however often the pass is used. After that the page has to go there and come back once more.
- The only permission is our own folder, Apps/CookToBook. So everything goes by the list of what is in that folder.
- A write names the version it replaces. Microsoft does not promise in writing that it looks at that here. If it does not, the numbers in exchange.js are what keeps an edit from getting lost, as with Google.
- The access token only ever goes to Microsoft Graph. A download has an address that needs none. From April 2027 on Microsoft replaces such addresses, for companies at least, by ones at Graph that do need it.
- Nothing is loaded for OneDrive until it is used.
