# OCCT STEP preview — third-party notices

This replaceable library is loaded only in a dedicated local Web Worker when the visitor selects STEP. No document is sent to any third party. The rest of the site exchanges only geometry through worker messages; the library is not modified or bundled with Orbivia code.

- occt-import-js 0.0.23, upstream commit c2148e54b456b571238d35cac037d304053d64b2, GNU LGPL 2.1: [complete wrapper source and build scripts](https://github.com/kovacsv/occt-import-js/tree/c2148e54b456b571238d35cac037d304053d64b2).
- Open CASCADE Technology 7.6.1, pinned upstream submodule d2abb6d844231cb8f29be6894440874a4700e4a5, GNU LGPL 2.1 with the Open CASCADE exception: [corresponding OCCT source](https://github.com/Open-Cascade-SAS/OCCT/tree/d2abb6d844231cb8f29be6894440874a4700e4a5).
- The package archive at https://registry.npmjs.org/occt-import-js/-/occt-import-js-0.0.23.tgz includes the distributable library, wrapper sources, build scripts and licenses. The SHA-512 SRI is `sha512-RFfYQXYFX5C1mB1Aywm0ShcUKzXOr/VzTnlzhBSDJOR6YCAPt1HYCzeXWg1vwwjn/cUxwqRNhhtf1dlewoZYCQ==`.

SHA-256:
- occt-import-js.js: 3fb44ce11d00611f9b3f3c5775d520ebab48930c1f08279b7b1316f05f0d3379
- occt-import-js.wasm: 33391fc9d94ea5c869a6718488bf0a9a464222bac9bdc764dfe1690cef281952
- license.occt-import-js.txt: 7ffe1954587c77dfba1cf8eb9b2ea743671fa6e63f9e7a2f258119d42e14eefe
- license.occt.txt: 090f8eb6ba63e72887c1f89b009fb1656cfda02d83b6e9805b20468520a5d77f

Rebuilding: check out the wrapper commit, initialize the OCCT submodule at the exact pin above, use its upstream build scripts and replace both JS and WASM together in this folder. Orbivia does not restrict modification or debugging of this library. The included license files control use and redistribution.

The exact corresponding source is also available on this same site and repository: [wrapper archive](sources/wrapper-source.tar.gz), SHA-256 `2bd3799b2ac56cbf3f0df6300a51c8890e137bd001462702b356f621e33ff192`; [OCCT archive](sources/occt-source.tar.gz), SHA-256 `2715d89a1bc44dfd34dab88f729c445ea93f6b57d6539b0c89614a80ae144a6c`. Both archives are deliberately separate from the lazily loaded runtime. See [the public notice](notice.html).
