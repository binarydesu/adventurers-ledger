# Notices

## No game content

Adventurer's Ledger contains no Dungeons & Dragons rules text, spells, monsters, images or other game
content. It reads that data at run time from a 5etools source. The person who runs the app selects that
source and is responsible for using data they are allowed to use. There is one exception, the demo of the hosted edition.

## The free rules in the demo

The folder `client/demo/srd` of the repository has data files with the free rules of 2014 and 2024. A build of the hosted
edition with `WITH_DEMO=1` copies them into the folder `demo`. No other build and no package has them.

> This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at
> https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License,
> available at https://creativecommons.org/licenses/by/4.0/legalcode.

> This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and
> available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative
> Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

The text comes from the data files of Open5e (https://github.com/open5e/open5e-api). The script `scripts/srd/build.mjs`
changes the form of the data, corrects mistakes and adds missing sentences of the free rules. The MIT license of this
project does not count for this folder.

## Trademarks

Adventurer's Ledger is unofficial fan software. It is not affiliated with, endorsed or sponsored by
Wizards of the Coast or the 5etools project. Dungeons & Dragons and D&D are trademarks of Wizards of
the Coast LLC.

## Third-party code

### 5etools

Parts of the data handling re-implement behaviour of 5etools and contain data derived from its source
code: the `_copy` / `_mod` / `_versions` inheritance rules (`server/data/copy.js`) and the list of source
abbreviations and names (`shared/source-names.js`). 5etools is released under the MIT License:

> MIT License
>
> Copyright (c) 2017 TheGiddyLimit and contributors
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
> associated documentation files (the "Software"), to deal in the Software without restriction,
> including without limitation the rights to use, copy, modify, merge, publish, distribute,
> sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or
> substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
> LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
> NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
> WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
> SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The look of the interface follows the 5etools site; no 5etools style sheets, fonts or images are copied.

### React

The web client bundles React and React DOM (MIT License, Copyright (c) Meta Platforms, Inc. and affiliates).

### PeerJS

The hosted edition brings the file `lib/peerjs.js` of PeerJS (MIT License, Copyright (c) 2015 Michelle Bu and Eric Zhang).
This file contains peerjs-js-binarypack (MIT License), eventemitter3 (MIT License), webrtc-adapter (BSD 3-Clause License),
sdp (MIT License) and MessagePack for JavaScript (ISC License). The license texts are in `lib/LICENSES.txt` of the hosted edition.
The static edition uses the PeerJS file of the 5etools site.

### Build and test tools (not shipped)

Vite (MIT License, Copyright (c) 2019-present VoidZero Inc. and Vite contributors),
@vitejs/plugin-react (MIT License, Copyright (c) 2019-present Yuxi (Evan) You and Vite contributors),
Playwright (Apache License 2.0, Copyright (c) Microsoft Corporation).
