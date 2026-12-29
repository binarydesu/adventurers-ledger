# Tags without a source get the wrong one (S)

**Status:** done

**Category:** bug

**Blocked by:** None

**Value:** A magic item in a rules text opens its window, and each link opens the correct entry.

**Problem:** A tag can leave out its source. The app then uses "PHB" for each kind. 5etools uses "DMG" for `item`,
`variantrule` and `disease`. A deity also has its pantheon in the address: name, pantheon, source. The app reads the
pantheon as the source.

A comparison of each tag with the address that 5etools 2.42.1 makes found these wrong links:

| Tag | Wrong | All |
|---|---|---|
| `item` | 1068 | 5373 |
| `deity` | 184 | 184 |
| `variantrule` | 7 | 6646 |
| `disease` | 4 | 11 |

The same source finds the entry for the window of the app. In the rules data of the app, 240 `item` tags have no source.
None of them finds its item with "PHB", and 206 find it with "DMG". This is a fault in all editions, not only on a
5etools site.

**Build:**

- Correct `DEFAULT_SOURCE` in `shared/tags.js`, and give the three kinds their own value.
- Build the address of a deity from its three parts.
- Look for other places that use "PHB" for an item without a source, and check each one against 5etools.

**Accept when:**

- An `item` tag without a source opens the window of the magic item.
- A test with real data compares the address of each tag with the rules of 5etools for the default source and the hash.
- The Foundry export has the same addresses.

## Comments

2026-12-29: In 5etools 2.42.1, each item of the starting equipment names its source, so "PHB" stays there
as the reserve for homebrew. The parts of a pack and the ammunition of a weapon take the source of their item.
