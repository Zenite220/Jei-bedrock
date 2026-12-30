// The router's screen, used by real network clients. Run by tests/run_server.py --client.
const { Bot, Server, sleep, text } = require('./bot')
const [port, log] = [Number(process.argv[2]), process.argv[3]]
let passed = 0
let failed = 0
let group = ''
function eq (what, got, want) {
  const sort = (v) => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x)
  if (sort(got) === sort(want)) passed++
  else { failed++; console.log(`FAIL ${group}: ${what} | got ${sort(got)} | want ${sort(want)}`) }
}
const M = (n) => `modularrouters:test_module_${n}`
const U = (n) => `modularrouters:${n}_upgrade`
const BASE = { 15: 'gui_redstone_alwaysx1', 16: 'gui_eco_offx1' }
const Y = 100
const tick = (n = 3) => sleep(50 * n + 60)
const real = (box) => Object.fromEntries(Object.entries(box).filter(([k]) => k < 15))

async function main () {
  const [a, b, c] = ['Ana', 'Ben', 'Cho'].map((n) => new Bot(n, port))
  const joined = await Promise.all([a, b, c].map((x) => x.until('spawn', 15000)))
  if (!joined.every(Boolean)) throw new Error(`players could not join: ${[a, b, c].flatMap((x) => x.errors)}`)
  await sleep(600)
  const s = new Server(a, log)
  const only = process.env.ONLY
  let x = 8
  /** A fresh router with three players next to it and empty pockets. */
  async function setup (name, slots = {}, pockets = {}) {
    group = name
    x += 4
    const z = 20
    for (const bot of [a, b, c]) {
      bot.closeBox()
      await s.ask('tp', { name: bot.name, x: x - 1, z: z + 2 })
      await s.ask('give', { name: bot.name, clear: true, slots: bot === a ? pockets : {} })
      bot.x = x
    }
    await s.ask('clear')
    await s.ask('place', { x, z, slots })
    await tick(4)
    return { x, z, open: (bot = a) => bot.openBox(x, Y, z), dump: () => s.ask('dump', { x, z }), total: () => s.ask('total', { x, z }) }
  }
  const pocketsOf = (bot) => s.ask('pockets', { name: bot.name })
  const tests = {
    async buttons () {
      const r = await setup('buttons', {}, { 0: ['minecraft:dirt', 5] })
      eq('nothing shown while closed', (await r.dump()).box, {})
      eq('opens', await r.open(), true)
      eq('the client sees the buttons', text(a.box), BASE)
      const modes = []
      for (let i = 0; i < 5; i++) {
        eq('click', await a.act('take', ['box', 15], ['cur']), true)
        await tick()
        modes.push([(await r.dump()).state.redstone, text(a.box)[15], a.get(['cur'])])
      }
      eq('five redstone modes, in Java\'s order', modes, ['low', 'high', 'never', 'pulse', 'always'].map((m) => [m, `gui_redstone_${m}x1`, null]))
      await a.act('place', ['box', 16], ['inv', 7]) // a touch or shift click moves the button to the inventory
      await tick()
      eq('eco on', [(await r.dump()).state.eco, text(a.box)[16], text(a.inv)], [true, 'gui_eco_onx1', { 0: 'dirtx5' }])
      await a.act('drop', ['box', 16])
      await tick()
      eq('dropping a button is only a click', [(await r.dump()).state.eco, await s.ask('loose')], [false, []])
      for (const slot of [0, 4, 12]) {
        await a.act('place', ['box', 16], ['box', slot])
        await tick()
        await a.act('place', ['box', 16], ['box', slot])
        await tick()
        eq(`a button put in slot ${slot} is only a click`, [(await r.dump()).state.eco, text(a.box)], [false, BASE])
      }
      await a.act('take', ['inv', 0], ['cur'])
      await a.act('swap', ['cur'], ['box', 15])
      await tick(5)
      eq('clicking with an item in hand gives it back', [(await r.dump()).state.redstone, text(a.box), await pocketsOf(a)],
        ['low', { ...BASE, 15: 'gui_redstone_lowx1' }, { inv: { 0: 'dirtx5' } }])
      eq('and the client agrees', [text(a.inv), a.get(['cur'])], [{ 0: 'dirtx5' }, null])
      await a.act('take', ['inv', 0], ['cur'], 2)
      await a.act('place', ['cur'], ['box', 17])
      await tick(5)
      eq('nothing can be left in an unused slot', [text(a.box)[17], text(a.inv)], [undefined, { 0: 'dirtx5' }])
      a.closeBox()
      await tick()
      eq('no buttons once closed', await r.dump(), { box: {}, state: { ...(await r.dump()).state, redstone: 'low', viewers: 0 } })
    },
    async slots () {
      const r = await setup('slots', {}, { 0: ['minecraft:dirt', 9], 1: [M('a')], 2: [M('b')], 3: [U('speed'), 64], 4: [U('speed'), 5], 5: [U('muffler'), 2], 6: ['minecraft:stone', 3], 7: [M('c')] })
      const before = await r.total()
      await r.open()
      const drag = async (from, to, n) => { await a.act('take', from, ['cur'], n); await tick(1); await a.act('place', ['cur'], to); await tick(4) }
      await drag(['inv', 0], ['box', 3])
      eq('a wrong item in a module slot goes back', [text(a.box), text(a.inv)[0]], [BASE, 'dirtx9'])
      await drag(['inv', 1], ['box', 4])
      eq('a module stays where it is put', text(a.box)[4], 'test_module_ax1')
      await a.act('place', ['inv', 2], ['box', 0])
      await tick(4)
      eq('shift-click sends a module to the first free module slot', real(text(a.box)), { 1: 'test_module_bx1', 4: 'test_module_ax1' })
      await drag(['inv', 7], ['box', 0])
      eq('by hand it can go into the buffer', text(a.box)[0], 'test_module_cx1')
      await drag(['box', 0], ['inv', 7])
      await drag(['inv', 3], ['box', 11])
      eq('at most 9 speed upgrades', [text(a.box)[11], (await r.dump()).state.modules], ['speed_upgradex9', 2])
      await drag(['inv', 4], ['box', 12])
      eq('one slot per type', real(text(a.box)), { 1: 'test_module_bx1', 4: 'test_module_ax1', 11: 'speed_upgradex9' })
      await a.act('place', ['inv', 5], ['box', 0])
      await tick(4)
      eq('shift-click sends an upgrade to a free upgrade slot', real(text(a.box)), { 1: 'test_module_bx1', 4: 'test_module_ax1', 10: 'muffler_upgradex2', 11: 'speed_upgradex9' })
      await a.act('place', ['inv', 6], ['box', 2])
      await tick(4)
      eq('shift-click of anything else goes to the buffer', real(text(a.box)), { 0: 'stonex3', 1: 'test_module_bx1', 4: 'test_module_ax1', 10: 'muffler_upgradex2', 11: 'speed_upgradex9' })
      await drag(['box', 4], ['box', 12])
      eq('a module in an upgrade slot goes to a module slot', real(text(a.box))[12] ?? real(text(a.box))[2], 'test_module_ax1')
      eq('nothing lost or copied', await r.total(), before)
      eq('client and server agree', [text(a.inv), text(a.box)], [(await pocketsOf(a)).inv, (await r.dump()).box])
    },
    async energy () {
      await s.ask('cost', { n: 'd', fe: 500 })
      const r = await setup('energy', { 1: [M('d')] }, { 0: [U('energy'), 2], 1: ['modularrouters:test_battery'] })
      await r.open()
      eq('warning: no upgrade', text(a.box), { 1: 'test_module_dx1', 17: 'gui_configurex1', ...BASE, 20: 'gui_energy_warning_nonex1' })
      await a.act('place', ['inv', 0], ['box', 10])
      await tick(4)
      eq('warning: low energy', text(a.box), { 1: 'test_module_dx1', 10: 'energy_upgradex2', 17: 'gui_configurex1', ...BASE, 19: 'gui_energy_gaugex1', 21: 'gui_energy_warning_lowx1' })
      await s.ask('set', { x: r.x, z: r.z, energy: 50000 })
      await tick()
      const nbt = JSON.stringify(a.box[19].raw.extra)
      eq('enough energy', text(a.box)[21], undefined)
      eq('the gauge says how much', /49,500|50,000/.test(nbt) && nbt.includes('/ 100,000 FE'), true)
      eq('and is half full', Math.abs(Number(/"Damage":\{"type":"int","value":(\d+)/.exec(nbt)?.[1] ?? 0) - 501) <= 6, true)
      await a.act('take', ['inv', 1], ['cur'])
      await a.act('place', ['cur'], ['box', 0])
      await tick()
      eq('direction button with an energy item', text(a.box)[18], 'gui_energy_from_routerx1')
      await a.act('take', ['box', 18], ['cur'])
      await tick()
      eq('turned', [(await r.dump()).state.direction, text(a.box)[18]], ['to_router', 'gui_energy_to_routerx1'])
      await a.act('take', ['box', 19], ['cur']) // may be refused: the gauge is a new item whenever the energy changes
      await tick()
      eq('taking the gauge changes nothing', [text(a.box)[19], (await pocketsOf(a)).cursor, (await r.dump()).state.direction], ['gui_energy_gaugex1', undefined, 'to_router'])
      await s.ask('cost', { n: 'd', fe: 0 })
    },
    async 'two players' () {
      const r = await setup('two players', { 0: ['minecraft:diamond', 40] }, { 0: ['minecraft:dirt', 64] })
      eq('both open it', [await r.open(a), await r.open(b)], [true, true])
      eq('same view', [text(b.box), (await r.dump()).state.viewers], [text(a.box), 2])
      await a.act('take', ['box', 15], ['cur'])
      await tick()
      eq('one clicks, both see it', [text(a.box)[15], text(b.box)[15]], ['gui_redstone_lowx1', 'gui_redstone_lowx1'])
      for (let i = 0; i < 12; i++) { // both grab the same stack at the same moment
        const got = await Promise.all([a.act('take', ['box', 0], ['cur']), b.act('take', ['box', 0], ['cur'])])
        eq('only one gets it', got.filter(Boolean).length, 1)
        const winner = got[0] ? a : b
        await tick(1)
        await winner.act('place', ['cur'], ['box', 0])
        await tick(1)
      }
      eq('still 40', (await r.total()).diamond, 40)
      a.closeBox()
      await tick()
      eq('the other player keeps the buttons', [text((await r.dump()).box ? b.box : []), (await r.dump()).state.viewers], [{ 0: 'diamondx40', 15: 'gui_redstone_lowx1', 16: 'gui_eco_offx1' }, 1])
      b.closeBox()
      await tick()
      eq('all closed', (await r.dump()).box, { 0: 'diamondx40' })
    },
    async 'random clicks' () {
      const r = await setup('random clicks', { 1: [M('j')], 10: [U('speed'), 9], 0: ['minecraft:dirt', 40] },
        { 0: ['minecraft:dirt', 30], 1: [M('a'), 1, { n: 1 }], 2: [M('b'), 1, { n: 2 }], 3: [U('stack'), 20], 4: ['minecraft:diamond', 12], 5: [U('energy'), 64] })
      await s.ask('give', { name: 'Ben', slots: { 0: ['minecraft:dirt', 50], 1: [M('c')], 2: [U('speed'), 9], 3: ['minecraft:stone', 7] } })
      await s.ask('give', { name: 'Cho', slots: { 0: ['minecraft:diamond', 3], 1: [U('muffler'), 9] } })
      await s.ask('place', { x: r.x, z: r.z, type: 'modular_router', slots: {} })
      await s.ask('hoppers', { x: r.x, z: r.z })
      await s.ask('pump', { on: true })
      const before = await r.total()
      await Promise.all([a, b, c].map((p) => p.openBox(r.x, Y, r.z)))
      let done = 0
      const pick = (n) => Math.floor(Math.random() * n)
      const end = Date.now() + 14000
      const play = async (p) => {
        while (Date.now() < end) {
          const slot = () => { const k = pick(10); return k < 5 ? ['box', pick(22)] : k < 8 ? ['inv', pick(9)] : ['cur'] }
          const from = slot(); const to = slot()
          const item = p.get(from)
          if (!item || String(from) === String(to)) { await sleep(5); continue }
          const kind = p.get(to) && p.get(to).id !== item.id ? 'swap' : 'place'
          if (await p.act(kind, from, to, kind === 'swap' ? undefined : 1 + pick(item.n))) done++
          if (pick(25) === 0) { p.closeBox(); await sleep(60); await p.openBox(r.x, Y, r.z) }
        }
      }
      await Promise.all([a, b, c].map(play))
      await s.ask('pump', { on: false })
      await s.ask('run', { command: `setblock ${r.x + 2} ${Y} ${r.z} redstone_block` })
      await s.ask('run', { command: `setblock ${r.x} ${Y - 1} ${r.z + 1} redstone_block` })
      await tick(6)
      console.log(`INFO ${done} accepted actions by 3 players while a module and two hoppers moved the buffer`)
      eq('many actions', done > 300, true)
      eq('no button got into a hopper', Object.values(await s.ask('hopped', { x: r.x, z: r.z })).flatMap(Object.values).filter((i) => i.startsWith('gui_')), [])
      eq('every item is still there, once', await r.total(), before)
      const views = [a, b, c].filter((p) => p.open)
      const box = (await r.dump()).box
      for (const p of views) eq(`${p.name} sees what the server has`, text(p.box), box)
      for (const p of [a, b, c]) {
        const server = await pocketsOf(p)
        eq(`${p.name}'s inventory`, [text(p.inv), p.get(['cur']) && `${text([p.get(['cur'])])[0]}`], [server.inv, server.cursor ?? null])
        eq(`no buttons in ${p.name}'s pockets`, Object.values(server.inv).filter((i) => i.startsWith('gui_')), [])
      }
      for (const p of [a, b, c]) p.closeBox()
      await tick(6)
      const end2 = (await r.dump()).box
      eq('nothing left in button slots', Object.keys(end2).filter((k) => k >= 15), [])
      eq('only modules in module slots', Object.entries(end2).filter(([k, v]) => k >= 1 && k <= 9 && !v.startsWith('test_module')), [])
      eq('and upgrades in upgrade slots', Object.entries(end2).filter(([k, v]) => k >= 10 && k <= 14 && !v.includes('upgrade')), [])
      eq('still every item once', await r.total(), before)
    },
    async 'changes while open' () {
      const r = await setup('changes while open', { 1: [M('b')], 10: [U('speed'), 9] }, { 0: ['minecraft:dirt', 4] })
      let closed = 0
      a.on('closed', () => closed++)
      await s.ask('run', { command: `setblock ${r.x} ${Y} ${r.z + 1} air` })
      await r.open()
      await tick(5)
      eq('the active look does not close it', [(await r.dump()).state.active, closed], [true, 0])
      await s.ask('place', { x: r.x + 1, z: r.z, type: 'minecraft:unpowered_comparator', state: { 'minecraft:cardinal_direction': 'west' } })
      await tick(8)
      eq('a change of variant waits', [(await r.dump()).state.type, closed], ['modular_router', 0])
      await a.act('place', ['inv', 0], ['box', 0])
      a.closeBox()
      await tick(8)
      eq('until it is closed', await r.dump(), { box: { 0: 'dirtx4', 1: 'test_module_bx1', 10: 'speed_upgradex9' }, state: { ...(await r.dump()).state, type: 'modular_router_emitter' } })
      eq('opens again', [await r.open(), text(a.box)[0]], [true, 'dirtx4'])
      await s.ask('run', { command: `setblock ${r.x} ${Y} ${r.z} air destroy` })
      await tick(6)
      eq('broken while open', [a.open, await s.ask('loose')], [null, ['dirtx4', 'modular_router_configuredx1']])
    },
    async security () {
      const list = (trusted) => ({ 'modularrouters:security': JSON.stringify({ owner: { id: 'nobody', name: 'x' }, trusted }) })
      const r = await setup('security', { 10: [U('security'), 1, list([])] }, { 0: ['modularrouters:override_card'], 1: ['minecraft:dirt', 9] })
      a.chat.length = 0
      a.select(3)
      eq('refused', await r.open(a), false)
      await tick()
      eq('with Java\'s message', a.chat.some((t) => t.includes('modularrouters.chatText.security.accessDenied')), true)
      a.select(0)
      await tick()
      eq('Override Card', await r.open(a), true)
      a.closeBox()
      a.select(3)
      await tick()
      eq('refused without it', await r.open(a), false)
      await s.ask('slot', { x: r.x, z: r.z, slot: 10 })
      await tick()
      eq('open to all without the upgrade', await r.open(a), true)
      a.closeBox()
      a.select(0)
    },
    async 'lost connection' () {
      const r = await setup('lost connection', { 0: ['minecraft:diamond', 7] })
      await s.ask('give', { name: 'Cho', slots: { 8: ['minecraft:dirt', 2] } })
      await r.open(c)
      await c.act('take', ['box', 0], ['cur'])
      await tick()
      const taken = c.act('take', ['box', 16], ['inv', 5])
      await sleep(5)
      c.quit()
      await taken
      await sleep(900)
      const now = await r.dump()
      eq('closed for the router', [now.state.viewers, Object.keys(now.box).filter((k) => k >= 15)], [0, []])
      const had = Object.values(await s.ask('left', { name: 'Cho' })).filter((i) => i && !i.startsWith('gui_')).sort()
      eq('the player left with the stack', [had, (await r.total()).diamond, await s.ask('loose')], [['diamondx7', 'dirtx2'], undefined, []])
    }
  }
  for (const [name, test] of Object.entries(tests)) {
    if (only && !only.split('+').includes(name)) continue
    try { await test() } catch (e) { failed++; console.log(`FAIL ${name} threw ${e.stack}`) }
  }
  for (const bot of [a, b, c]) if (bot.errors.length) { failed++; console.log(`FAIL ${bot.name}: ${bot.errors.slice(0, 3)}`) }
  console.log(`RESULT ${passed} checks passed, ${failed} failed (clients)`)
  a.command('/scriptevent test:end x')
  await sleep(300)
}
main().catch((e) => { failed++; console.log('FAIL', e.stack) }).finally(() => process.exit(failed ? 1 : 0))
