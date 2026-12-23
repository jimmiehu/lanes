#!/usr/bin/env node
// STANDS IN FOR macOS's afconvert in a driven check: the sound copied as it is.
import { copyFileSync } from 'node:fs'
const a = process.argv.slice(2)
copyFileSync(a[a.length - 2], a[a.length - 1])
