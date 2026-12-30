// The particles, sounds and flying items a game client is told to show. Run by tests/run_server.py --client.
const { Bot, Server, sleep } = require('./bot')
const [port, log] = [Number(process.argv[2]), process.argv[3]]
let passed = 0
let failed = 0
let group = ''
function ok (what, value) { if (value) passed++; else { failed++; console.log(`FAIL ${group}: ${what}`) } }
const Y = 100

async function main () {
  const a = new Bot('Ana', port)
  const seen = { particle: {}, sound: {}, entity: {}, volume: {} }
  const count = (kind, name) => { seen[kind][name] = (seen[kind][name] ?? 0) + 1 }
  a.c.on('spawn_particle_effect', (p) => count('particle', p.particle_name))
  a.c.on('play_sound', (p) => { count('sound', p.name); seen.volume[p.name] = p.volume })
  a.c.on('add_entity', (p) => count('entity', p.entity_type))
  if (!await a.until('spawn', 15000)) throw new Error(`could not join: ${a.errors}`)
  await sleep(600)
  const s = new Server(a, log)
  const command = (c) => s.ask('run', { command: c })
  const text = (key, value) => command(`modularrouters:config_text ${key} ${value}`)
  /** What a client is shown in a second and a half */
  async function watch (ms = 1500) { for (const k in seen) seen[k] = {}; await sleep(ms); return JSON.parse(JSON.stringify(seen)) }
  let x = 8
  async function setup (name, kind, settings, item, front, upgrades = {}) {
    group = name
    x += 6
    const z = 20
    await s.ask('tp', { name: 'Ana', x: x - 1, z: z + 2 })
    await s.ask('place', { x, z, state: { 'minecraft:cardinal_direction': 'north' }, slots: { ...(item ? { 0: item } : {}), ...upgrades } })
    if (front) await s.ask('place', { x, z: z - 1, ...front })
    await sleep(120)
    await s.ask('module', { x, z, slot: 1, kind, settings: { facing: 'front', ...settings } })
    return { x, z }
  }
  const only = process.env.ONLY
  const chest = { type: 'minecraft:chest' }
  const tests = {
    async beams () {
      const at = await setup('sender', 'sender_module_1', {}, ['minecraft:dirt', 64], chest)
      let v = await watch()
      ok(`beam and flying item ${JSON.stringify(v)}`, v.particle['modularrouters:beam_thick'] > 0 && v.entity['modularrouters:flying_item'] > 0)
      await text('senderParticles', false); v = await watch(); ok('switched off', !v.particle['modularrouters:beam_thick']); await text('senderParticles', true)
      a.command('/modularrouters:options renderFlyingItems false'); await sleep(200); v = await watch()
      ok(`one player without flying items ${JSON.stringify(v.entity)}`, v.particle['modularrouters:beam_thick'] > 0 && !v.entity['modularrouters:flying_item'])
      a.command('/modularrouters:options renderFlyingItems true')
      await s.ask('slot', { ...at, slot: 10, item: ['modularrouters:muffler_upgrade', 2] }); await sleep(300); v = await watch(); ok('two Mufflers', !v.particle['modularrouters:beam_thick'])
      await setup('puller', 'puller_module_2', { targets: [{ d: 'minecraft:overworld', x: x + 6, y: Y, z: 19, f: 'up' }] }, undefined, { ...chest, slots: { 0: ['minecraft:dirt', 64] } })
      v = await watch(); ok('beam', v.particle['modularrouters:beam_thick'] > 0)
      await text('pullerParticles', false); v = await watch(); ok('switched off', !v.particle['modularrouters:beam_thick']); await text('pullerParticles', true)
    },
    async blocks () {
      for (const [kind, key, item, front] of [['placer_module', 'placerParticles', ['minecraft:stone', 9]], ['breaker_module', 'breakerParticles', undefined, { type: 'minecraft:stone' }]]) {
        for (const on of [true, false]) {
          await text(key, on)
          await setup(kind, kind, {}, item, front)
          const v = await watch(1300)
          ok(`${on} ${JSON.stringify(v)}`, Boolean(Object.keys(v.particle).length) === on && Boolean(v.sound['dig.stone'] ?? v.sound['use.stone']) === on)
        }
        await text(key, true)
      }
      for (const on of [true, false]) {
        await text('extruderSound', on)
        await setup('extruder', 'extruder_module_1', { redstone: 'always', augments: { range_down: 14 } }, ['minecraft:stone', 9], undefined)
        await s.ask('place', { x: x + 1, z: 20, type: 'minecraft:redstone_block' })
        const v = await watch(2500); ok(`extruder ${on} ${JSON.stringify(v.sound)}`, Object.keys(v.sound).some((k) => /stone/.test(k)) === on)
      }
      await text('extruderSound', true)
    },
    async items () {
      await setup('flinger', 'flinger_module', { speed: 1 }, ['minecraft:dirt', 64])
      let v = await watch(); ok(`smoke and thud ${JSON.stringify(v)}`, v.particle['minecraft:basic_smoke_particle'] > 0 && v.sound['modularrouters.thud'] > 0)
      await text('flingerEffects', false); v = await watch(); ok('switched off', !v.particle['minecraft:basic_smoke_particle'] && !v.sound['modularrouters.thud']); await text('flingerEffects', true)
      for (const on of [true, false]) {
        await text('vacuumParticles', on)
        const at = await setup('vacuum', 'vacuum_module', { facing: 'none' })
        await s.ask('drop', { x: at.x + 2, z: at.z, item: ['minecraft:dirt', 9] })
        v = await watch(2200); ok(`${on} ${JSON.stringify(v.particle)}`, Boolean(v.particle['minecraft:cauldron_explosion_emitter']) === on)
      }
      await text('vacuumParticles', true)
    },
    async errors () {
      const at = await setup('errors', 'void_module')
      await s.ask('place', { x: at.x + 1, z: at.z, ...chest })
      const errorOf = async (what, act) => { await sleep(300); for (const k in seen) seen[k] = {}; await act(); await sleep(400); ok(`${what} ${JSON.stringify(seen.sound)}`, seen.sound['modularrouters.error'] === 1) }
      const onChest = async () => { a.sneak(true); await sleep(150); a.use(at.x + 1, Y, at.z); await sleep(300); a.sneak(false) }
      a.select(0)
      await s.ask('hold', { name: 'Ana', kind: 'distributor_module', targets: 8 }); await errorOf('a ninth target', onChest)
      await s.ask('give', { name: 'Ana', clear: true, slots: { 0: ['modularrouters:camouflage_upgrade'] } }); await errorOf('a chest as camouflage', onChest)
      await s.ask('give', { name: 'Ana', clear: true, slots: { 0: ['modularrouters:regex_filter'] } }); await sleep(200)
      a.useAir(); await a.nextForm(); await a.click('regex'); await a.click('('); await errorOf('a bad expression', () => a.click('add')); await a.click(undefined)
    },
    async player () {
      const at = await setup('player', 'void_module')
      await s.ask('place', { x: at.x + 1, z: at.z, ...chest })
      const targets = [{ d: 'minecraft:overworld', x: at.x + 1, y: Y, z: at.z, f: 'up' }]
      await s.ask('hold', { name: 'Ana', kind: 'sender_module_2', settings: { targets } }); a.select(0)
      let v = await watch(1200); ok(`target box ${JSON.stringify(v.particle)}`, v.particle['modularrouters:highlight_face'] >= 6)
      const marks = await s.ask('markers', {}); ok(`a mark through walls, for one player ${JSON.stringify(marks)}`, JSON.stringify(marks) === JSON.stringify([[at.x + 1.5, Y + 0.5, at.z + 0.5, 1, false]]) && a.marks > 0)
      const click = async () => { a.sneak(true); await sleep(150); a.use(at.x + 1, Y, at.z); await sleep(400); a.sneak(false) }
      await click(); await click()
      await command('modularrouters:config bleepVolume 0.25'); for (const k in seen) seen[k] = {}; await click()
      ok(`sound at the chosen volume ${JSON.stringify(seen.volume)}`, seen.volume['modularrouters.success'] === 0.25); await command('modularrouters:config bleepVolume 0.5')
      const camo = { 'modularrouters:camouflage': '{"block":"dirt","state":""}' }
      await s.ask('slot', { ...at, slot: 10, item: ['modularrouters:camouflage_upgrade', 1, camo] }); await sleep(400)
      await s.ask('give', { name: 'Ana', clear: true, slots: { 0: ['modularrouters:modular_router'] } }); await sleep(200)
      v = await watch(1200); ok(`camouflaged routers are shown ${JSON.stringify(v.particle)}`, v.particle['modularrouters:highlight_face'] >= 6)
      a.command('/modularrouters:options heldRouterShowsCamoRouters false'); await sleep(300)
      v = await watch(1200); ok('switched off', !v.particle['modularrouters:highlight_face'])
      a.command('/modularrouters:options moduleGuiBackgroundTint false'); await s.ask('hold', { name: 'Ana', kind: 'void_module', settings: {} }); await sleep(300)
      a.useAir(); const f = await a.nextForm(); ok('background without colour', f?.parts.background.icon.includes('module_plain/void_module')); await a.click(undefined)
    }
  }
  for (const [name, test] of Object.entries(tests)) {
    if (only && !only.split('+').includes(name)) continue
    try { await test() } catch (e) { failed++; console.log(`FAIL ${name} threw ${e.stack}`) }
  }
  if (a.errors.length) { failed++; console.log('FAIL', a.errors.slice(0, 3)) }
  console.log(`RESULT ${passed} checks passed, ${failed} failed (client)`)
  a.command('/scriptevent test:end x')
  await sleep(300)
}
main().catch((e) => { failed++; console.log('FAIL', e.stack) }).finally(() => process.exit(failed ? 1 : 0))
