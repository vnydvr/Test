# Third-party notices

## Stockfish / Stockfish.js

- Engine: Stockfish 19 Lite, single-threaded WebAssembly.
- JavaScript/WebAssembly port: Stockfish.js 19.0.1 by Nathan Rugg and contributors.
- npm package: `stockfish@19.0.1`.
- Upstream repositories:
  - https://github.com/nmrugg/stockfish.js/tree/v19.0.1
  - https://github.com/official-stockfish/Stockfish
- License: GNU General Public License, version 3. The complete text is in `Stockfish-GPL-3.0.txt`.
- The application downloads the upstream release files unmodified on first launch and runs the engine in a separate Web Worker using the UCI text protocol.

The downloaded files are pinned and checked against these SHA-256 digests before execution:

| File | SHA-256 |
|---|---|
| `stockfish-19-lite-single.js` | `ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a` |
| `stockfish-19-lite-single.wasm` | `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de` |

Stockfish is provided without warranty, as described in the GPL.
