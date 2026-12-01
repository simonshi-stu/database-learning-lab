# sql.js 1.17.0

The browser lab uses the official npm package [`sql.js@1.17.0`](https://www.npmjs.com/package/sql.js/v/1.17.0) from [sql-js/sql.js](https://github.com/sql-js/sql.js). Its WebAssembly build reports SQLite **3.54.1** via `SELECT sqlite_version()`.

Archive: `https://registry.npmjs.org/sql.js/-/sql.js-1.17.0.tgz`

Archive SHA-512 (npm `dist.integrity`, verified before extraction):

```text
sha512-HNdo5+2eSTEm7iLcfXUd2mjZX3Oe+5mJ0uDgIpirS7gSLHhZIw9kWDWxNcDVeFGEIBxJlkgo525g0CZJoH8GgA==
```

These files are copied byte-for-byte, retaining the archive's basenames. The unmodified `LICENSE` contains the upstream notices.

| Archive member | Bytes | SHA-256 |
| --- | ---: | --- |
| `package/dist/sql-wasm.js` | 63,692 | `d6a9cc234ef1104c49d5c3756bc5c85e312213e9d072fdcdb4523089a51d0fcd` |
| `package/dist/sql-wasm.wasm` | 688,280 | `6918fd54c1192011b85af0365a819411285bb5579b9ae6a7308778a1750a2765` |
| `package/LICENSE` | 2,199 | `60a3f6e4d7b29b4321359e683b36cf198d24f58e24582070f56e6fa89d5ee2be` |

Serve these assets alongside `lab.html`; no npm install, build, CDN or remote database is needed at runtime.
