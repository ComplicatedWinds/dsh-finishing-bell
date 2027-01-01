/*! Finishing Bell by ComplicatedWinds (ComplicatedWinds/dsh-finishing-bell)
 * Copyright (C) 2026 ComplicatedWinds
 * SPDX-License-Identifier: GPL-3.0-only
 * See NOTICE for the attribution term under GPLv3 section 7(b).
 */
import { text } from 'node:stream/consumers'

// Schemastery 3.21.0 restores serialized callbacks. Finishing Bell only uses
// declarative settings. Reject code strings in the build copy, including refs.
const source = await text(process.stdin)
const restore = /if \(typeof schema\.callback === "string"\) try \{\s*schema\.callback = new Function\("return " \+ schema\.callback\)\(\);\s*\} catch \{\}/g
if (source.match(restore)?.length !== 1) {
  throw new Error('Schemastery callback handling changed. Review it before building.')
}
const safe = source.replace(restore,
  'if (typeof schema.callback === "string") throw new TypeError("String callbacks are not supported");')
process.stdout.write(safe)
