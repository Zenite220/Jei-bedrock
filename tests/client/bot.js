// A test player on a real network connection. It keeps its own copy of every slot from what the server sends,
// exactly as a game client does, so comparing that copy with the server's inventory shows desync.
const { EventEmitter } = require('events')
const fs = require('fs')
const path = require('path')
const { join } = require('./connect')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const AIR = { network_id: 0, count: 0, metadata: 0, has_stack_id: false, block_runtime_id: 0, extra: { has_nbt: 'false', can_place_on: [], can_destroy: [] } }
const short = (id) => id.replace(/^\w+:/, '')
const text = (list) => Object.fromEntries((list ?? []).map((x, i) => [i, x && `${short(x.id)}x${x.n}`]).filter((e) => e[1]))

const SCREENS = JSON.parse(/SCREENS = (.*);/.exec(fs.readFileSync(path.join(__dirname, '../../BP/scripts/data_screens.js'), 'utf8'))[1])
/** Raw text with translation keys instead of translations */
const plain = (x) => typeof x === 'string' ? x : !x ? '' : Array.isArray(x) ? '' : x.text ?? (x.translate !== undefined ? `${x.translate}${x.with ? `(${(x.with.rawtext ?? x.with).map(plain)})` : ''}` : (x.rawtext ?? []).map(plain).join(''))

/** Slots are written as ['box', 15], ['inv', 0] or ['cur']. */
class Bot extends EventEmitter {
  constructor (name, port) {
    super()
    this.setMaxListeners(50)
    Object.assign(this, { name, inv: Array(36).fill(null), ui: Array(60).fill(null), box: null, open: null, names: {}, blocks: {},
      request: -1, waiting: new Map(), players: {}, chat: [], forms: [], bars: [], sel: 0, tick: 0n, errors: [], flags: [] })
    const c = this.c = join(name, port)
    // Marks through walls come in a packet (328, primitive shapes) that this library cannot read yet: count them instead.
    this.marks = 0
    const read = c.readPacket.bind(c)
    c.readPacket = (packet) => {
      const id = (packet[0] & 127) | (packet[1] & 7) << 7
      if (id === 328) this.marks++
      else read(packet)
    }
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
    c.on('modal_form_request', (p) => {
      const f = JSON.parse(p.data)
      const title = plain(f.title)
      const entry = title.startsWith('mr:entry;')
      const name = entry ? 'entry' : /^mr:([^;]*);/.exec(title)?.[1]
      const names = entry ? [] : [...(name.startsWith('module.') ? SCREENS.module : []), ...SCREENS[name]].map((x) => x[0])
      const parts = {}
      const list = f.buttons ?? f.elements?.filter((x) => x.type === 'button') ?? []
      const mark = f.elements?.at(-1)?.type
      if (!entry && mark !== (name === 'book' ? 'divider' : 'header')) this.errors.push(`${name}: ends with ${mark}`)
      if (!entry && list.length !== names.length) this.errors.push(`${name}: ${list.length} elements, not ${names.length}`)
      list.forEach((x, i) => { if (plain(x.text) !== '') parts[names[i]] = { text: plain(x.text), icon: x.image?.data } })
      this.forms.push({ id: p.form_id, name, mark: f.elements?.at(-1)?.type, names, parts, entry, title, body: plain(f.content), value: f.content?.[0]?.default })
      this.emit('form')
    })
    c.on('add_player', (p) => { this.players[p.username] = p.runtime_id })
    c.on('set_title', (p) => { if (/action_bar/.test(p.type)) this.bars.push(p.text) })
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

  async stackRequest (actions) {
    const id = this.request
    this.request -= 2
    const answer = new Promise((resolve) => { this.waiting.set(id, resolve); setTimeout(() => resolve(null), 2000) })
    this.c.queue('item_stack_request', { requests: [{ request_id: id, actions: actions(id), custom_names: [], cause: -1 }] })
    return answer
  }

  /**
   * Lay one of each item in the crafting grid and take the result, as a player does.
   * @param {Object<number, number>} grid grid cell (0-3 in the inventory, 0-8 at an open crafting table) -> inventory slot
   * @param {number[]} to inventory slots for the results @param {number[]} counts how many of each, 1 when missing
   */
  async craft (recipe, grid, to, counts = []) {
    if (!this.open) {
      const opened = this.until('open', 1000)
      this.c.queue('interact', { action_id: 'open_inventory', target_entity_id: this.rid, has_position: false })
      if (!await opened) return 'no inventory'
    }
    const first = this.open.window_type === 'workbench' ? 32 : 28
    const at = (cell, sid) => ({ slot_type: { container_id: 'crafting_input' }, slot: first + Number(cell), stack_id: sid })
    const laid = await this.stackRequest(() => Object.entries(grid).map(([cell, from]) => ({ type_id: 'place', legacy_type_id: 1, count: 1, source: this.place(['inv', from]), destination: at(cell, 0) })))
    if (laid?.status !== 'ok') return `laying out: ${laid?.status}`
    const slots = laid.containers.filter((x) => x.slot_type.container_id === 'crafting_input').flatMap((x) => x.slots)
    const cells = Object.keys(grid).map((cell) => at(cell, slots.find((x) => x.slot === first + Number(cell)).item_stack_id))
    const { network_id: id } = this.recipes.find((x) => x.recipe_id === recipe)
    const r = await this.stackRequest((request) => [{ type_id: 'craft_recipe', legacy_type_id: 12, recipe_network_id: id, times_crafted: 1 },
      ...cells.map((source) => ({ type_id: 'consume', legacy_type_id: 5, count: 1, source })),
      ...to.flatMap((slot, n) => [...(to.length > 1 ? [{ type_id: 'create', legacy_type_id: 6, result_slot_id: n }] : []),
        { type_id: 'take', legacy_type_id: 0, count: counts[n] ?? 1, source: { slot_type: { container_id: 'creative_output' }, slot: 50, stack_id: request }, destination: this.place(['inv', slot]) }])])
    return r?.status ?? 'no answer'
  }

  // ---------------------------------------------------------------- forms
  /** @returns {Promise<{name: string, parts: object}|null>} the form the server shows next; parts holds the visible elements by name */
  async nextForm (ms = 2500) {
    if (!this.forms.length && !await this.until('form', ms)) return null
    this.form = this.forms.shift()
    return this.form
  }

  /** Click an element by name, or answer a text entry with its text, or close the form with undefined. @returns the next form */
  async click (answer, ms) {
    const { id, names, entry } = this.form
    const index = entry ? 0 : names.indexOf(answer)
    if (answer !== undefined && index < 0) throw new Error(`form ${this.form.name} has no ${answer}`)
    const closed = answer === undefined
    this.c.queue('modal_form_response', { form_id: id, has_response_data: !closed, ...(closed ? {} : { data: JSON.stringify(entry ? [answer] : index) }),
      has_cancel_reason: closed, ...(closed ? { cancel_reason: 'closed' } : {}) })
    this.form = null
    return closed ? null : this.nextForm(ms)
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
