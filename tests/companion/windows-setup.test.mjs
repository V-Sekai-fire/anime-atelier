// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {mkdtemp, readdir, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import test from 'node:test'
import {nativeRuntime} from '../../companion/native.mjs'
import {installCloth} from '../../companion/windows/setup.mjs'

// Keep the real temp directory and command construction. Substitute only
// subprocesses and the pixi install so testing a package cannot install
// dependencies on the host.
async function setupFixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'Anime Atelier & cloth! '))
  t.after(() => rm(root, {recursive: true, force: true}))
  const runtime = nativeRuntime({env: {FORMA_NEDO_HOME: root}})
  const calls = []
  function run(program, args, options) {
    calls.push({program, args, options})
    if (program === 'git.exe') {
      if (args[2] === 'checkout') writeFileSync(join(args[1], 'revision'), args.at(-1))
      if (args[2] === 'rev-parse') return readFileSync(join(args[1], 'revision'), 'utf8')
      if (args[2] === 'status') return ''
    }
  }
  // The shared installer is exercised by its own tests; here it only stands up
  // the environment interpreter the build and probes dispatch to.
  let installs = 0
  async function install() {
    installs++
    const python = runtime.bakeCommand(null).program
    mkdirSync(dirname(python), {recursive: true})
    writeFileSync(python, 'mock Python')
  }
  return {runtime, root, calls, run, install, installed: () => installs}
}

test('Windows cloth setup pins both sources and tests the exact companion commands', async t => {
  const {runtime, root, calls, run, install, installed} = await setupFixture(t)
  await installCloth(runtime, run, install)
  assert.deepEqual((await readdir(root)).sort(), ['env', 'metal', 'source'])
  assert.equal(installed(), 1)
  const refs = calls.filter(({args}) => args[2] === 'checkout').map(({args}) => args.at(-1))
  assert.equal(refs.length, 2)
  const setup = readFileSync(new URL('../../scripts/cloth-bake/setup.sh', import.meta.url), 'utf8')
  for (const revision of refs) {
    assert.match(revision, /^[0-9a-f]{40}$/)
    assert.ok(setup.includes(revision), 'the same upstream revision should be used on macOS and Windows')
  }
  // Both platforms build the same environment through the shared pixi installer.
  assert.ok(setup.includes('cloth-python.mjs') && setup.includes(' base '),
    'macOS and Windows should share the pinned pixi environment definition')
  // The native accelerator is built from the pinned checkout with the environment's interpreter.
  const python = runtime.bakeCommand(null).program
  const build = calls.filter(({program, args}) => program === python && args[0] === '-m' && args[1] === 'pip')
  assert.equal(build.length, 1)
  assert.deepEqual(build[0].args, ['-m', 'pip', 'install', join(root, 'source')])
  const probes = calls.filter(({args}) => args.includes('--probe'))
  assert.deepEqual(probes, [null, 'auto'].map(backend => {
    const {program, args, options} = runtime.bakeCommand(backend)
    return {program, args: [...args, '--probe'], options}
  }))
  calls.length = 0
  await installCloth(runtime, run, install)
  assert.ok(!calls.some(({args}) => args[0] === 'clone'))
  assert.equal(calls.filter(({args}) => args.includes('--probe')).length, 2)
})

test('Windows cloth setup preserves an existing unrecognized source checkout', async t => {
  const {runtime, root, calls, run, install} = await setupFixture(t)
  mkdirSync(join(root, 'source'))
  const existing = join(root, 'source', 'revision')
  writeFileSync(existing, 'user revision')
  await assert.rejects(installCloth(runtime, run, install), /Expected a clean/)
  assert.equal(readFileSync(existing, 'utf8'), 'user revision')
  assert.ok(!calls.some(({args}) => args.includes('checkout') || args[1] === 'pip'))
})

test('a failed Windows download can be retried without touching unrelated files', async t => {
  const {runtime, root, run, install} = await setupFixture(t)
  writeFileSync(join(root, 'unrelated'), 'keep')
  await assert.rejects(installCloth(runtime, (program, args, options) => {
    if (args[0] === 'clone') throw new Error('bad network')
    run(program, args, options)
  }, install), /bad network/)
  assert.deepEqual(await readdir(root), ['unrelated'])
  await installCloth(runtime, run, install)
  assert.equal(readFileSync(join(root, 'unrelated'), 'utf8'), 'keep')
})
