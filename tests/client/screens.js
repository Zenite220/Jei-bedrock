// The module, filter and manual screens, item use and crafting, used by real network clients. Run by tests/run_server.py --client.
const { Bot, Server, sleep } = require('./bot')
const [port, log] = [Number(process.argv[2]), process.argv[3]]
let passed = 0
let failed = 0
let group = ''
const sort = (v) => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x)
function eq (what, got, want) {
  if (sort(got) === sort(want)) passed++
  else { failed++; console.log(`FAIL ${group}: ${what} | got ${sort(got)} | want ${sort(want)}`) }
}
const ok = (what, value) => eq(what, !!value, true)
const M = (n) => `modularrouters:${n}`
const Y = 100
const text = (f, name) => f?.parts[name]?.text
const words = (f, name) => text(f, name)?.replace(/^[cs]:..;/, '')
const icon = (f, name) => f?.parts[name]?.icon?.replace('textures/modularrouters/gui/widgets/', '')

async function main () {
  const [a, b] = ['Ana', 'Ben'].map((n) => new Bot(n, port))
  const joined = await Promise.all([a, b].map((x) => x.until('spawn', 15000)))
  if (!joined.every(Boolean)) throw new Error(`players could not join: ${[a, b].flatMap((x) => x.errors)}`)
  await sleep(600)
  const s = new Server(a, log)
  let x = 8
  /** Clean pockets, a free spot; the first item is in the hand */
  async function setup (name, slots = {}, others = {}) {
    group = name
    x += 6
    const z = 20
    a.sneak(false)
    for (const bot of [a, b]) {
      bot.closeBox()
      bot.forms.length = 0
      await s.ask('tp', { name: bot.name, x: bot === a ? x - 1 : x + 1, z: z + 2 })
      const all = Object.entries(bot === a ? slots : others)
      await s.ask('give', { name: bot.name, clear: true })
      for (let i = 0; i < all.length; i += 6) await s.ask('give', { name: bot.name, slots: Object.fromEntries(all.slice(i, i + 6)) }) // commands have a size limit
      bot.select(0)
    }
    await s.ask('clear')
    await sleep(250)
    return { x, z }
  }
  const hand = (slot = 0, name = 'Ana') => s.ask('item', { name, slot })
  const settings = async (slot = 0) => (await hand(slot)).settings
  async function use (bot = a) { bot.forms.length = 0; bot.useAir(); return bot.nextForm() }
  /** Click a series of elements. @returns the last form */
  async function clicks (...names) { let f; for (const n of names) f = await a.click(n); return f }
  /** Click a block; the first click of a client that does not know the block only makes the server send it. */
  async function useOn (bx, by, bz, face = 1) { if (a.blocks[[bx, by, bz]] === undefined) { a.use(bx, by, bz, face); await sleep(300); a.forms.length = 0 } a.use(bx, by, bz, face); await sleep(300) }

  const tests = {
    async module () {
      await setup('module', { 0: [M('sender_module_1')], 1: ['minecraft:dirt', 5], 2: [M('redstone_augment'), 3], 3: [M('range_up_augment'), 20], 4: [M('regulator_augment'), 2], 10: ['minecraft:stone', 3] })
      let f = await use()
      eq('opens', f?.name, 'module.basic')
      eq('title, picture', [text(f, 'title'), f.parts.background.icon], ['item.modularrouters:sender_module_1', 'textures/modularrouters/gui/module/sender_module_1'])
      eq('inventory: the module itself is hidden', [text(f, 'hotbar_0'), words(f, 'hotbar_1'), text(f, 'hotbar_1')?.slice(0, 5), text(f, 'inv_1')?.slice(0, 5)], [undefined, 'tile.dirt.default.name', 'c: 5;', 'c: 3;'])
      eq('pictures: vanilla by number, own by path', [f.parts.hotbar_1.icon, /textures/.test(f.parts.hotbar_2.icon)], [String(3 * 65536), true])
      eq('no redstone or regulator buttons without augments', [f.parts.redstone, f.parts.regulator], [undefined, undefined])
      const was = await settings()
      f = await clicks('whitelist', 'match_damage', 'match_components', 'match_item_tag', 'match_all', 'termination', 'direction_left')
      const now = await settings()
      eq('every toggle', ['whitelist', 'matchDamage', 'matchComponents', 'matchItemTags', 'matchAll'].map((k) => was[k] !== now[k]), Array(5).fill(true))
      eq('termination and direction', [now.termination, now.facing], ['ran', 'left'])
      eq('shown', [icon(f, 'direction_left'), icon(f, 'direction_none'), icon(f, 'termination'), icon(f, 'whitelist')], ['direction_left_on', 'direction_none', 'terminate_ran', `whitelist_${now.whitelist}`])
      f = await a.click('hotbar_1')
      eq('selected', text(f, 'hotbar_1').slice(0, 2), 's:')
      f = await a.click('filter_4')
      eq('a copy of one item', [text(f, 'filter_4'), text(f, 'hotbar_1').slice(0, 5)], ['c:  ;tile.dirt.default.name', 'c: 5;'])
      await clicks('hotbar_1', 'filter_5')
      await clicks('inv_1', 'inv_1')
      eq('each item once; a double click puts it in the first free slot', Object.fromEntries(Object.entries((await settings()).filter).map(([k, v]) => [k, v.t])), { 0: 'minecraft:stone', 4: 'minecraft:dirt' })
      f = await a.click('filter_4')
      eq('taken out again', Object.keys((await settings()).filter), ['0'])
      f = await clicks('hotbar_2', 'augment_0', 'hotbar_3', 'augment_1')
      f = await clicks('hotbar_4', 'hotbar_4')
      eq('augments up to their limits', [(await settings()).augments, (await hand(2)), (await hand(3))?.n], [[['redstone', 1], ['range_up', 8], ['regulator', 1]], (await hand(2)), 12])
      eq('redstone and regulator appear', [icon(f, 'redstone'), text(f, 'regulator')], ['redstone_always', '0'])
      f = await clicks('redstone', 'redstone')
      eq('redstone mode', [(await settings()).redstone, icon(f, 'redstone')], ['high', 'redstone_high'])
      f = await a.click('regulator')
      eq('asks for a number', [f?.entry, f?.value?.toString(), /0 → 64/.test(JSON.stringify(f))], [true, '0', false])
      f = await a.click('12')
      eq('regulator', [(await settings()).regulator, text(f, 'regulator')], [12, '12'])
      await a.click('regulator'); f = await a.click('65')
      eq('out of range is refused', [(await settings()).regulator, f?.name], [12, 'module.basic'])
      f = await a.click('augment_1')
      eq('augment comes back', [(await settings()).augments[1], (await hand(3)).n], [null, 20])
      f = await a.click('help')
      eq('help', [text(f, 'help_filter'), f.parts.help_direction !== undefined], ['modularrouters.guiText.popup.filter', true])
      ok('help tells what the module does', text(f, 'help').includes('port.usage.sender_module_1') && text(f, 'augment_0').includes('port.usage.redstone_augment'))
      await a.click(undefined)
      await sleep(200)
      eq('closed', a.forms.length, 0)
      f = await use()
      eq('opens again with everything', [icon(f, 'direction_left'), text(f, 'regulator'), words(f, 'filter_0')], ['direction_left_on', '12', 'tile.stone.stone.name'])
      await a.click(undefined)
    },
    async specific () {
      await setup('specific', { 0: [M('activator_module')], 1: [M('breaker_module')], 2: [M('detector_module')], 3: [M('distributor_module')], 4: [M('flinger_module')], 5: [M('fluid_module')], 6: [M('player_module')], 7: [M('vacuum_module')], 8: [M('extruder_module_2')], 9: ['minecraft:stone', 7], 10: [M('xp_vacuum_augment')], 11: [M('regulator_augment')] })
      const open = async (slot, name) => { a.select(slot); await sleep(100); const f = await use(); eq('screen', f?.name, `module.${name}`); return f }
      const close = () => a.click(undefined)
      let f = await open(0, 'activator')
      f = await clicks('action', 'sneak', 'look_or_entity_mode')
      let m = await settings(0)
      eq('activator', [m.action, m.sneaking, m.entityMode, icon(f, 'look_or_entity_mode')], ['use_item_on_entity', true, 'random', 'entity_random'])
      f = await clicks('action', 'action', 'look_or_entity_mode')
      eq('looks up', [(await settings(0)).look, icon(f, 'look_or_entity_mode')], ['above', 'look_above']); await close()
      await open(1, 'breaker'); await a.click('match_type'); eq('breaker', (await settings(1)).matchType, 'block'); await close()
      await open(2, 'detector'); await a.click('signal_level'); await a.click('7'); f = await a.click('signal_type')
      m = await settings(2); eq('detector', [m.signalLevel, m.strongSignal, text(f, 'signal_type')], [7, true, 'modularrouters.itemText.misc.strongSignal.true']); await close()
      await open(3, 'distributor'); await a.click('strategy'); f = await a.click('transfer_direction')
      m = await settings(3); eq('distributor', [m.strategy, m.transfer, (await hand(3)).id], ['random', 'to_router', 'distributor_module_pull']); await close()
      await open(4, 'flinger'); await a.click('speed'); await a.click('2.5'); await a.click('pitch'); await a.click('-45'); await a.click('yaw'); f = await a.click('61')
      m = await settings(4); eq('flinger', [m.speed, m.pitch, m.yaw, text(f, 'speed')], [2.5, -45, 0, '2.5']); await close()
      f = await open(5, 'fluid'); eq('no regulator yet', f.parts.fluid_regulator, undefined)
      await a.click('max_transfer'); await a.click('500'); f = await a.click('transfer_direction')
      const pouring = (await settings(5)).transfer === 'from_router'
      if (!pouring) f = await a.click('transfer_direction')
      f = await clicks('force_empty', 'inv_2', 'augment_0'); eq('regulator', [text(f, 'fluid_regulator'), text(f, 'regulation_type')], ['0', '%'])
      f = await clicks('regulation_type', 'fluid_regulator'); await a.click('3000'); m = await settings(5)
      eq('fluid', [m.maxTransfer, m.transfer, m.forceEmpty, m.regulateAbsolute, m.regulator], [500, 'from_router', true, true, 3000])
      await a.click('regulation_type'); eq('percent again', (await settings(5)).regulator, 100); await close()
      await open(6, 'player'); f = await clicks('transfer_direction', 'section')
      m = await settings(6); eq('player', [m.transfer, m.section], ['from_router', 'main_no_hotbar']); await close()
      f = await open(7, 'vacuum'); eq('plain vacuum', f.parts.xp_type, undefined); f = await clicks('inv_1', 'augment_0'); eq('XP', text(f, 'xp_type'), 'item.experience_bottle.name'); await close()
      await open(8, 'extruder_2'); f = await clicks('inv_0', 'template_4'); eq('template', text(f, 'template_4').slice(0, 5), 'c: 7;')
      await a.click('template_4'); f = await a.click('3'); eq('fewer', [(await settings(8)).template[4].n, text(f, 'template_4').slice(0, 5)], [3, 'c: 3;']); await close()
      await s.ask('hold', { name: 'Ana', kind: 'energy_distributor_module', settings: {} }); await sleep(300)
      await open(0, 'energy_distributor'); await a.click('transfer_direction'); m = await settings(0); eq('energy distributor', [m.transfer, (await hand(0)).id], ['to_router', 'energy_distributor_module_pull']); await close()
    },
    async filters () {
      const at = await setup('filters', { 0: [M('bulk_item_filter')], 1: [M('inspection_filter')], 2: [M('mod_filter')], 3: [M('tag_filter')], 4: [M('regex_filter')], 9: ['minecraft:dirt', 4], 10: ['minecraft:oak_planks', 4], 11: ['minecraft:stone', 1] })
      const open = async (slot, name) => { a.select(slot); await sleep(100); const f = await use(); eq('screen', f?.name, name); return f }
      let f = await open(0, 'bulk_item_filter')
      f = await clicks('inv_0', 'inv_1', 'inv_0', 'filter_0')
      eq('bulk', [(await hand(0)).filter.items.map((i) => i.t), words(f, 'filter_0')], [['minecraft:oak_planks'], 'tile.planks.oak.name']); await a.click(undefined)
      await s.ask('place', { x: at.x, z: at.z, type: 'minecraft:barrel', slots: { 0: ['minecraft:diamond', 3], 1: ['minecraft:oak_planks', 1], 5: ['minecraft:apple', 1] } })
      a.sneak(true); await sleep(200); await useOn(at.x, Y, at.z); a.sneak(false)
      eq('merged an inventory', (await hand(0)).filter.items.map((i) => i.t), ['minecraft:oak_planks', 'minecraft:diamond', 'minecraft:apple'])
      a.forms.length = 0; await sleep(200)
      await open(1, 'inspection_filter'); f = await clicks('subject', 'operator', 'value'); await a.click('40'); f = await clicks('add', 'match')
      const one = (await hand(1)).filter
      eq('inspection', [one.items.length, one.items[0][2], one.matchAll, text(f, 'value')], [1, 40, true, '0'])
      f = await a.click('delete_0'); eq('deleted', (await hand(1)).filter.items, []); await a.click(undefined)
      await open(2, 'mod_filter'); f = await a.click('hotbar_0'); eq('candidate', text(f, 'candidate'), 'Modular Routers'); await a.click('add'); await a.click('inv_0'); f = await a.click('add')
      eq('mod', [(await hand(2)).filter.items, text(f, 'entry_1')], [['modularrouters', 'minecraft'], 'Minecraft']); await a.click(undefined)
      await open(3, 'tag_filter'); f = await a.click('inv_1'); const tag = text(f, 'candidate'); ok('has a tag', /planks|wood|:/.test(tag)); await a.click('add')
      f = await a.click('inv_1')
      eq('tag', (await hand(3)).filter.items, [tag])
      if (f.parts.select) { f = await a.click('select'); ok('list opens', f.parts.option_0); const second = text(f, 'option_1') ?? text(f, 'option_0'); f = await a.click(text(f, 'option_1') ? 'option_1' : 'option_0'); eq('chosen', text(f, 'candidate'), second) }
      await a.click(undefined)
      await open(4, 'regex_filter'); await a.click('regex'); await a.click('^dia'); f = await a.click('add'); eq('regex', [(await hand(4)).filter.items, text(f, 'entry_0')], [['^dia'], '/^dia/'])
      await a.click('regex'); await a.click('(('); f = await a.click('add'); eq('bad pattern', [(await hand(4)).filter.items.length, !!f.parts.error], [1, true]); await a.click(undefined)
    },
    async nested () {
      const at = await setup('nested', { 0: ['minecraft:dirt'], 1: [M('regex_filter')] })
      await s.ask('place', { ...at, slots: { 0: ['minecraft:cobblestone', 8], 2: [M('dropper_module')], 10: [M('sync_upgrade')], 11: [M('speed_upgrade'), 2] } })
      await sleep(400)
      ok('router opens', await a.openBox(at.x, Y, at.z))
      const slot = a.box.findIndex((i) => i && /configure/.test(i.id))
      ok('configure button', slot > 0)
      await a.act('take', ['box', slot], ['cur']); await sleep(250)
      a.closeBox()
      let f = await a.nextForm()
      eq('choose a module', [f?.name, words(f, 'module_1')?.split('\n')[0], words(f, 'buffer_0'), f?.parts.module_0, text(f, 'upgrade_1')?.slice(0, 5)], ['select_module', 'item.modularrouters:dropper_module', 'tile.cobblestone.name', undefined, 'c: 2;'])
      f = await a.click('module_1'); eq('its screen, with back', [f?.name, icon(f, 'back')], ['module.basic', 'back'])
      f = await clicks('hotbar_1', 'filter_0')
      f = await clicks('filter_0', 'filter_0'); eq('smart filter in the module', f?.name, 'regex_filter')
      await a.click('regex'); await a.click('cobble'); await a.click('add')
      f = await a.click('back'); eq('back to the module', f?.name, 'module.basic')
      f = await clicks('match_damage', 'direction_down')
      f = await a.click('back'); eq('back to the list', f?.name, 'select_module')
      f = await a.click('upgrade_0'); eq('sync upgrade', f?.name, 'sync_upgrade'); await a.click('tuning'); f = await a.click('5'); eq('tuned', text(f, 'tuning'), '5'); await a.click(undefined)
      const m = (await s.ask('item', { ...at, slot: 2 })).settings
      eq('stored in the router', [m.facing, m.whitelist, m.filter[0].t], ['down', false, M('regex_filter')])
      await sleep(1200)
      eq('and the module does nothing: the filter blocks cobblestone', (await s.ask('dump', at)).box[0], 'cobblestonex8')
      // someone breaks the router while its form is open
      await a.openBox(at.x, Y, at.z); await a.act('take', ['box', slot], ['cur']); await sleep(250); a.closeBox(); f = await a.nextForm(); f = await a.click('module_1')
      await s.ask('gone', at); f = await a.click('whitelist', 700); eq('gone router: screen stays closed', f, null)
    },
    async shared () {
      const at = await setup('shared')
      await s.ask('place', { ...at, slots: { 1: [M('void_module')] } })
      await sleep(300)
      const opened = await Promise.all([a, b].map(async (p) => {
        await p.openBox(at.x, Y, at.z); const slot = p.box.findIndex((i) => i && /configure/.test(i.id)); return slot
      }))
      await a.act('take', ['box', opened[0]], ['cur']); await sleep(200); b.closeBox(); await sleep(150); a.closeBox(); await sleep(400)
      eq('only the one who asked gets to choose', b.forms.length, 0)
      let f = await a.nextForm(); f = await a.click('module_0')
      const m = await s.ask('item', { ...at, slot: 1 })
      await s.ask('slot', { ...at, slot: 1, item: null })
      await s.ask('slot', { ...at, slot: 1, item: [M('dropper_module')] })
      f = await a.click('whitelist', 800)
      eq('a click on a module that was replaced does nothing', [(await s.ask('item', { ...at, slot: 1 })).settings.whitelist, f?.name ?? null], [m.settings.whitelist, 'module.basic'])
    },
    async targets () {
      const at = await setup('targets', { 0: [M('sender_module_2')], 1: [M('distributor_module')], 2: [M('player_module')], 3: [M('sync_upgrade')], 4: [M('security_upgrade')], 5: [M('camouflage_upgrade')] })
      await s.ask('place', { x: at.x, z: at.z, type: 'minecraft:chest' }); await s.ask('place', { x: at.x + 2, z: at.z, type: 'minecraft:barrel' }); await s.ask('place', { x: at.x - 2, z: at.z, type: 'minecraft:gold_block' })
      a.sneak(true); await sleep(200)
      await useOn(at.x, Y, at.z)
      eq('target', (await settings(0)).targets.map((t) => [t.x, t.y, t.z, t.f]), [[at.x, Y, at.z, 'up']])
      await useOn(at.x + 2, Y, at.z, 5)
      eq('one target only', (await settings(0)).targets.map((t) => [t.x, t.f]), [[at.x + 2, 'east']])
      a.useAir(); await sleep(300)
      eq('cleared', (await settings(0)).targets, [])
      a.select(1); await sleep(300)
      await useOn(at.x, Y, at.z); await useOn(at.x + 2, Y, at.z); eq('two targets', (await settings(1)).targets.length, 2)
      await useOn(at.x, Y, at.z); eq('one removed', (await settings(1)).targets.map((t) => t.x), [at.x + 2])
      await useOn(at.x - 2, Y, at.z); eq('a block without inventory clears them', (await settings(1)).targets, [])
      a.select(2); await sleep(300); await useOn(at.x - 2, Y, at.z); eq('player module', (await settings(2)).owner?.name, 'Ana')
      a.select(3); await sleep(300); a.useAir(); await sleep(300); const tuning = (await hand(3)).data.tuning; ok('tuned at random', tuning >= 0 && tuning < 20)
      a.select(4); await sleep(300); a.useAir(); await sleep(300); eq('security owner', JSON.parse((await hand(4)).data.security ?? '{}').owner?.name, 'Ana')
      a.select(5); await sleep(300); await useOn(at.x - 2, Y, at.z); ok('camouflage', Object.keys((await hand(5)).data).length === 1 && (await hand(5)).lore > 0)
      a.sneak(false)
      await sleep(200); await s.ask('gone', at)
      await s.ask('place', { ...at, slots: { 10: [M('camouflage_upgrade')] } })
      await s.ask('gone', { x: at.x - 2, z: at.z })
      // the camouflaged upgrade put in by hand changes the router's look
      await sleep(300); ok('open', await a.openBox(at.x, Y, at.z)); eq('out and in', [await a.act('take', ['box', 10], ['inv', 20]), await a.act('place', ['inv', 5], ['box', 10])], [true, true]); a.closeBox(); await sleep(1500)
      ok(`looks different: ${await s.ask('block', at)} ${sort(await s.ask('item', { ...at, slot: 10 }))}`, /camo/.test(await s.ask('block', at)))
      a.closeBox()
    },
    async usage () {
      await setup('usage', { 0: [M('speed_upgrade'), 3], 1: [M('blank_module')] })
      a.chat.length = 0; a.useAir(); await sleep(400)
      ok('an upgrade without settings tells what it does', a.chat.some((c) => c.includes('usage.item.speed_upgrade')))
      a.chat.length = 0; a.select(1); await sleep(200); a.useAir(); await sleep(400); eq('a crafting part says nothing', a.chat.filter((c) => c.includes('usage')), [])
    },
    async trusted () {
      await setup('trusted', { 0: [M('security_upgrade')] })
      a.others = Object.values(a.entities ?? {})
      const ben = a.players.Ben
      const click = async () => {
        a.c.queue('inventory_transaction', { transaction: { legacy: { legacy_request_id: 0 }, transaction_type: 'item_use_on_entity', actions: [],
          transaction_data: { entity_runtime_id: ben, action_type: 'interact', hotbar_slot: 0, held_item: a.inv[0].raw, player_pos: a.pos, click_pos: { x: 0, y: 0, z: 0 } } } })
        await sleep(400)
      }
      const who = async () => (JSON.parse((await hand(0)).data.security ?? '{}').trusted ?? []).map((p) => p.name)
      await click(); eq('Ben is trusted', await who(), ['Ben'])
      await click(); eq('once', await who(), ['Ben'])
      a.sneak(true); await sleep(200); await click(); eq('and no longer', await who(), []); a.sneak(false)
    },
    async crafting () {
      const at = await setup('crafting', { 0: [M('blank_module'), 5], 1: ['minecraft:iron_pickaxe'], 2: ['minecraft:lava_bucket'] })
      await s.ask('enchant', { name: 'Ana', slot: 1, ench: 'fortune', level: 2 }); await sleep(200)
      eq('breaker', await a.craft('modularrouters:breaker_module_iron', { 0: 0, 1: 1 }, [5]), 'ok'); await sleep(300)
      eq('takes over the enchantments', [(await hand(5)).id, (await settings(5)).enchants], ['breaker_module_iron', [['fortune', 2]]])
      a.closeBox()
      await s.ask('give', { name: 'Ana', clear: true, slots: { 0: [M('sender_module_1')], 1: [M('stack_augment'), 4] } }); await sleep(300)
      let f = await use(); f = await clicks('hotbar_1', 'augment_0', 'direction_up'); await a.click(undefined); await sleep(200)
      eq('configured', [(await settings(0)).augments, await hand(1)], [[['stack', 4]], null])
      const reset = a.recipes.find((r) => r.recipe_id.includes('reset') && r.recipe_id.includes('sender_module_1'))
      ok('has a reset recipe', reset)
      eq('reset', await a.craft(reset.recipe_id, { 0: 0 }, [5]), 'ok'); await sleep(400); a.closeBox()
      eq('fresh module, augments back', [(await settings(5)).facing, (await settings(5)).augments.filter(Boolean), Object.values((await s.ask('pockets', { name: 'Ana' })).inv).sort()], ['none', [], ['sender_module_1x1', 'stack_augmentx4']])
      await s.ask('give', { name: 'Ana', clear: true, slots: { 0: [M('blank_module')], 1: ['minecraft:iron_pickaxe'] } }); await s.ask('enchant', { name: 'Ana', slot: 1, ench: 'silk_touch', level: 1 })
      await s.ask('place', { ...at, type: 'minecraft:crafting_table' }); await sleep(300); await a.openBox(at.x, Y, at.z)
      eq('at a crafting table', [await a.craft('modularrouters:breaker_module_iron', { 0: 0, 1: 1 }, [5]), await sleep(300), (await settings(5)).enchants], ['ok', undefined, [['silk_touch', 1]]])
      a.closeBox()
      await s.ask('give', { name: 'Ana', clear: true, slots: { 0: [M('sender_module_1')], 1: [M('sender_module_1')], 2: [M('sender_module_1')], 3: [M('sender_module_1')], 4: ['minecraft:ender_pearl'] } })
      await sleep(300); await a.openBox(at.x, Y, at.z)
      eq('four Senders Mk2', await a.craft('modularrouters:sender_module_2_x4', { 0: 0, 2: 1, 6: 2, 8: 3, 4: 4 }, [10, 11, 12, 13]), 'ok'); await sleep(300)
      eq('four of them', Object.values((await s.ask('pockets', { name: 'Ana' })).inv), Array(4).fill('sender_module_2x1'))
      a.closeBox()
    },
    async manual () {
      await setup('manual', { 0: [M('manual')] })
      let f = await use()
      eq('contents', [f?.name, !!f.parts.entry_0, f.parts.back], ['book', true, undefined])
      let seen = 0
      const top = Object.keys(f.parts).filter((k) => /^entry_/.test(k))
      for (const c of top) {
        f = await a.click(c)
        const entries = Object.keys(f.parts).filter((k) => /^entry_/.test(k))
        ok(`category ${c}`, entries.length)
        for (const e of entries) {
          f = await a.click(e)
          for (;;) { seen++; if (!f) throw new Error(`${c} ${e}: no page`); if (!f.parts.next) break; f = await a.click('next') }
          f = await a.click('back')
        }
        f = await a.click('back')
      }
      ok(`read ${seen} pages`, seen > 60)
      await a.click(undefined)
    }
  }
  const only = process.env.ONLY
  for (const [name, test] of Object.entries(tests)) {
    if (only && !only.split('+').includes(name)) continue
    try { await test() } catch (e) { failed++; console.log(`FAIL ${name} threw ${e.stack}`) }
  }
  for (const bot of [a, b]) if (bot.errors.length) { failed++; console.log(`FAIL ${bot.name}: ${bot.errors.slice(0, 3)}`) }
  console.log(`RESULT ${passed} checks passed, ${failed} failed (clients)`)
  a.command('/scriptevent test:end x')
  await sleep(300)
}
main().catch((e) => { failed++; console.log('FAIL', e.stack) }).finally(() => process.exit(failed ? 1 : 0))
