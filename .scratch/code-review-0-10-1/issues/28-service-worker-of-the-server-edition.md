# Two faults in the service worker of the server edition (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** The installed app starts with the current page, and shows pictures also with full storage.

**Problem:**

- `client/public/sw.js:38`: with full storage, a picture fails although the network answered. `client/hosted-sw.js`
  handles this case.
- The page "/" goes into the cache only at the installation. After an update, a start without a connection can get the
  old page.

**Build:**

- Catch the error of the cache, as the hosted edition does.
- Renew "/" in the cache after each good load of the page.

**Accept when:**

- A test with full storage shows the picture.
- A test updates the app and starts it without a connection. The new page opens.

## Comments

2026-12-28: Done. The tests run the worker with stand-ins for the storage and the network.
