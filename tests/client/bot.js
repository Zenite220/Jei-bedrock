// A test player on a real network connection. It keeps its own copy of every slot from what the server sends,
// exactly as a game client does, so comparing that copy with the server's inventory shows desync.
const { EventEmitter } = require('events')
const fs = require('fs')
const { join } = require('./connect')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const AIR = { network_id: 0, count: 0, metadata: 0, has_stack_id: false, block_runtime_id: 0, extra: { has_nbt: 'false', can_place_on: [], can_destroy: [] } }
const short = (id) => id.replace(/^\w+:/, '')
const text = (list) => Object.fromEntries((list ?? []).map((x, i) => [i, x && `${short(x.id)}x${x.n}`]).filter((e) => e[1]))

/** Slots are written as ['box', 15], ['inv', 0] or ['cur']. */
class Bot extends EventEmitter {
  constructor (name, port) {
    super()
    Object.assign(this, { name, inv: Array(36).fill(null), ui: Array(60).fill(null), box: null, open: null, names: {}, blocks: {},
      request: -1, waiting: new Map(), chat: [], sel: 0, tick: 0n, errors: [], flags: [] })
    const c = this.c = join(name, port)
    c.on('error', (e) => this.errors.push(e.message.slice(0, 200)))
    c.on('kick', (p) => this.errors.push(`kick ${p.message}`))
    c.on('start_game', (p) => { this.pos = { ...p.player_position }; this.rid = p.runtime_entity_id })
    c.on('item_registry', (p) => p.itemstates.forEach((s) => { this.names[s.runtime_id] = s.name }))
    c.on('inventory_content', (p) => {
      const list = this.list(p.window_id)
      if (!list) return
      p.input.forEach((item, i) => { list[i] = this.convert(item) })
      if (list === this.box) list.length = p.input.length
    })
    c.on('inventory_slot', (p) => { const l = this.list(p.window_id); if (l) l[p.slot] = this.convert(p.item) })
    c.on('inventory_transaction', ({ transaction }) => { // how the server changes the cursor
      for (const a of transaction.actions) {
        if (a.source_type !== 'container') continue
        const list = this.list(a.window_id === 124 ? 'ui' : a.window_id === 0 ? 'inventory' : a.window_id)
        if (list) list[a.slot] = this.convert(a.new_item)
      }
    })
    c.on('item_stack_response', (p) => p.responses.forEach((r) => {
      const done = this.waiting.get(r.request_id)
      this.waiting.delete(r.request_id)
      done?.(r)
    }))
    c.on('container_open', (p) => { this.open = p; this.box = []; this.emit('open', p) })
    c.on('container_close', (p) => {
      if (p.server) c.queue('container_close', { window_id: p.window_id, window_type: p.window_type, server: false })
      this.open = null
      this.emit('closed', p)
    })
    c.on('move_player', (p) => {
      if (String(p.runtime_id ?? p.runtime_entity_id) !== String(this.rid)) return
      this.pos = { ...p.position }
      this.flags.push('handled_teleport')
    })
    c.on('update_block', (p) => { if (!p.layer) this.blocks[[p.position.x, p.position.y, p.position.z]] = p.block_runtime_id })
    c.on('crafting_data', (p) => { this.recipes = [...p.shapeless_recipes, ...p.shaped_recipes].map((r) => r.recipe ?? r) })
    c.on('packet_violation_warning', (p) => this.errors.push(`${p.packet_id}: ${p.reason}`))
    c.on('text', (p) => this.chat.push(JSON.stringify(p, (k, v) => typeof v === 'bigint' ? String(v) : v)))
    c.on('spawn', () => {
      c.queue('serverbound_loading_screen', { type: 1 })
      c.queue('serverbound_loading_screen', { type: 2 })
      this.loop = setInterval(() => this.move(), 50)
      this.emit('spawn')
    })
  }

  convert (item) {
    return item?.network_id ? { id: this.names[item.network_id] ?? String(item.network_id), n: item.count, sid: item.stack_id, raw: item } : null
  }

  list (window) {
    return window === 'inventory' || window === 0 ? this.inv : window === 'ui' || window === 124 ? this.ui
      : this.open && window === this.open.window_id ? this.box : null
  }

  move () {
    const zero = { x: 0, z: 0 }
    this.c.queue('player_auth_input', { pitch: 0, yaw: 0, position: this.pos, move_vector: zero, head_yaw: 0, input_data: this.flags,
      input_mode: 'mouse', play_mode: 'normal', interaction_model: 'crosshair', interact_rotation: zero, tick: this.tick++,
      delta: { x: 0, y: 0, z: 0 }, analogue_move_vector: zero, camera_orientation: { x: 0, y: 0, z: 1 }, raw_move_vector: zero })
    this.flags = this.sneaking ? ['sneaking', 'sneak_down', 'sneak_current_raw', 'persist_sneak'] : []
  }

  until (event, ms = 2500) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), ms)
      this.once(event, (p) => { clearTimeout(timer); resolve(p ?? true) })
    })
  }

  select (slot) {
    this.sel = slot
    this.c.queue('mob_equipment', { runtime_entity_id: this.rid, item: this.inv[slot]?.raw ?? AIR, slot, selected_slot: slot, window_id: 'inventory' })
  }

  /** Right-click a block. The server only accepts a click that names the block it has there. */
  use (x, y, z, face = 1) {
    this.c.queue('inventory_transaction', { transaction: { legacy: { legacy_request_id: 0 }, transaction_type: 'item_use', actions: [],
      transaction_data: { action_type: 'click_block', trigger_type: 'player_input', block_position: { x, y, z }, face, hotbar_slot: this.sel,
        hand: 'main_hand', held_item: this.inv[this.sel]?.raw ?? AIR, player_pos: this.pos, click_pos: { x: 0.5, y: 1, z: 0.5 },
        block_runtime_id: (this.blocks[[x, y, z]] ?? 0) >>> 0, client_prediction: 'success', client_cooldown_state: 'off' } } })
  }

  sneak (on) {
    if (on === !!this.sneaking) return
    this.sneaking = on
    this.flags = on ? ['start_sneaking', 'sneaking', 'sneak_down', 'sneak_current_raw', 'persist_sneak'] : ['stop_sneaking']
  }

  /** Right-click without pointing at a block */
  useAir () {
    this.c.queue('inventory_transaction', { transaction: { legacy: { legacy_request_id: 0 }, transaction_type: 'item_use', actions: [],
      transaction_data: { action_type: 'click_air', trigger_type: 'player_input', block_position: { x: 0, y: 0, z: 0 }, face: 255, hotbar_slot: this.sel,
        hand: 'main_hand', held_item: this.inv[this.sel]?.raw ?? AIR, player_pos: this.pos, click_pos: { x: 0, y: 0, z: 0 },
        block_runtime_id: 0, client_prediction: 'failure', client_cooldown_state: 'off' } } })
  }

  /** Craft as the recipe book does. @param {number[]} from inventory slots of the ingredients @param {number[]} to slots for the results */
  async craft (recipe, from, to, opt = {}) {
    const id = this.request
    this.request -= 2
    const r = this.recipes.find((x) => x.recipe_id === recipe)
    const result = { slot_type: { container_id: opt.out ?? 'creative_output' }, slot: 50, stack_id: id }
    const actions = [{ type_id: 'craft_recipe_auto', legacy_type_id: 13, recipe_network_id: r.network_id, times_crafted: 1, ingredients: r.input.flat().filter((i) => i.type !== 'invalid') },
      ...(opt.results ? [{ type_id: 'results_deprecated', legacy_type_id: 19, times_crafted: 1, result_items: r.output.map((o) => ({ ...o, extra: undefined, ...opt.fix })) }] : []),
      ...from.map((i) => ({ type_id: 'consume', legacy_type_id: 5, count: 1, source: this.place(['inv', i]) })),
      ...to.flatMap((i, n) => [...(to.length > 1 ? [{ type_id: 'create', legacy_type_id: 6, result_slot_id: n }] : []),
        { type_id: 'take', legacy_type_id: 0, count: r.output[n].count, source: result, destination: this.place(['inv', i]) }])]
    const answer = new Promise((resolve) => { this.waiting.set(id, resolve); setTimeout(() => resolve(null), 2000) })
    this.c.queue('item_stack_request', { requests: [{ request_id: id, actions, custom_names: [], cause: -1 }] })
    return (await answer)?.status ?? 'no answer'
  }

  async openBox (x, y, z, ms = 1000) {
    this.closeBox()
    for (let i = 0; i < 2; i++) { // a wrong first click makes the server send the block's ID
      const opened = this.until('open', this.blocks[[x, y, z]] === undefined ? 300 : ms)
      this.use(x, y, z)
      if (await opened) { await sleep(150); return true }
    }
    return false
  }

  closeBox () {
    if (!this.open) return
    this.c.queue('container_close', { window_id: this.open.window_id, window_type: this.open.window_type, server: false })
    this.open = null
  }

  get ([where, i]) { return (where === 'cur' ? this.ui[0] : where === 'box' ? this.box?.[i] : this.inv[i]) ?? null }

  put ([where, i], value) {
    if (where === 'cur') this.ui[0] = value
    else if (where === 'inv') this.inv[i] = value
    else if (this.box) this.box[i] = value
  }

  place ([where, i]) {
    return { slot_type: { container_id: { box: 'container', cur: 'cursor' }[where] ?? (i < 9 ? 'hotbar' : 'inventory') }, slot: i ?? 0,
      stack_id: this.get([where, i])?.sid ?? 0 }
  }

  /** One inventory action: take, place, swap or drop. @returns whether the server accepted it */
  async act (kind, from, to, count) {
    const id = this.request
    this.request -= 2
    const a = this.get(from)
    const b = to && this.get(to)
    const action = { type_id: kind, legacy_type_id: { take: 0, place: 1, swap: 2, drop: 3 }[kind], source: this.place(from) }
    if (kind !== 'swap') action.count = count ?? a?.n ?? 1
    if (to) action.destination = this.place(to)
    if (kind === 'drop') action.randomly = false
    const answer = new Promise((resolve) => { this.waiting.set(id, resolve); setTimeout(() => resolve(null), 2000) })
    this.c.queue('item_stack_request', { requests: [{ request_id: id, actions: [action], custom_names: [], cause: -1 }] })
    const r = await answer
    if (r?.status !== 'ok') return false
    const result = (place) => r.containers?.filter((c) => c.slot_type.container_id === place.slot_type.container_id)
      .flatMap((c) => c.slots).find((s) => s.slot === place.slot)
    if (kind === 'swap') { this.put(from, b); this.put(to, a) } else {
      const s = result(action.source)
      const d = to && result(action.destination)
      if (to) this.put(to, d?.count ? { ...(b ?? a), n: d.count, sid: d.item_stack_id } : null)
      this.put(from, s?.count ? { ...a, n: s.count, sid: s.item_stack_id } : null)
    }
    return true
  }

  command (command) {
    this.c.queue('command_request', { command, origin: { type: 'player', uuid: '00000000-0000-0000-0000-000000000000', request_id: '',
      player_entity_id: 0n }, internal: false, version: 'latest' })
  }

  quit () { clearInterval(this.loop); try { this.c.disconnect() } catch { /* already gone */ } }
}

/** Asks the test pack to do or tell something. The answer comes back through the server's log. */
class Server {
  constructor (bot, log) { this.bot = bot; this.log = log; this.id = 0 }

  async ask (op, args = {}) {
    const id = ++this.id
    this.bot.command(`/scriptevent test:ask ${JSON.stringify({ id, op, ...args })}`)
    for (let i = 0; i < 150; i++) {
      await sleep(20)
      const all = fs.readFileSync(this.log, 'utf8')
      const at = all.lastIndexOf(`REPLY {"id":${id},`)
      const end = all.indexOf('\n', at)
      if (at < 0 || end < 0) continue
      const reply = JSON.parse(all.slice(at + 6, end))
      if (reply.error) throw new Error(reply.error)
      return reply.value
    }
    throw new Error(`no answer to ${op}`)
  }
}
module.exports = { Bot, Server, sleep, text }
