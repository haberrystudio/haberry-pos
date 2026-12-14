# Haberry POS

Independent single-counter Windows retail pilot derived from [Dukaan POS](https://github.com/AbdulHannan031/dukaan-pos). See LICENSE for original attribution. Original revision 2e9098ed27ddc00a7630564cb8124bcaaabdf4b0. Upstream activation keys do not apply.

Use Node 22.17+ and npm ci, npm run typecheck, npm run build, npm start. Use npm run dist:win for a Windows package. Do not seed installed stores.

## Pilot checks

Run npm test for disposable SQLite transaction checks. Windows stores local data under the app user-data folder in data/haberry.db. Verify a backup on another PC before live use. Do not share a SQLite file between counters.

## Licensing

The first launch starts a local 14-day trial. For a private vendor build generate a dedicated key with node scripts/keygen.mjs and set PUBLIC_KEY_B64 in src/main/services/license.ts before packaging. Store private.pem offline outside the distribution. Issue with node scripts/make-license.mjs --shop "Demo" --machine DEVICE_ID --months 12. Licence verification is local with seven days of grace. Machine changes may require reissue.

## Scope

Pilot only. Single till and whole units. Credit refunds are blocked pending settlement support. No Indian GST invoice engine, central subscription service, online payments, managed updates, scale interface or multi-till synchronisation. No service console. Test printers, scans, restoration and end-of-day balances before deployment.

## Vendor operations

Run only on the trusted vendor PC. Keep licensing/private.pem and licensing/subscriptions.db backed up securely together. Never distribute them with a shop installer. For repeat sales use this ledger instead of the standalone signer. Verify payment separately first. Plan names are recorded for administration and do not enforce feature limits.

    node scripts/vendor.mjs issue "Demo Shop" 0123456789ABCDEF professional 12 PAYMENT-001
    node scripts/vendor.mjs list
    node scripts/vendor.mjs reprint PAYMENT-001

Use a fresh payment reference for each confirmed renewal. Reissuing to the same shop and device extends the later of today and its current expiration. A duplicate reference fails. The ledger does not sync, revoke offline keys or process payments.

After building, node scripts/smoke.cjs exercises setup, login and opening New Sale in a temporary Windows profile. Set POS_EXE to the unpacked Windows executable to test packaging.
