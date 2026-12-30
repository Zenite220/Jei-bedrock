// Crafts every recipe of the add-on at a crafting table. ONLY="2of4": every fourth recipe, for several servers side by side.
const fs = require('fs')
const path = require('path')
const { Bot, Server, sleep } = require('./bot')
const [port, log] = [Number(process.argv[2]), process.argv[3]]
const dir = path.join(__dirname, '../../BP/recipes')
const TAG = { 'minecraft:wool': 'minecraft:lime_wool', 'minecraft:arrow': 'minecraft:arrow' }
let passed = 0
let failed = 0
const short = (id) => id.replace(/^\w+:/, '')

async function main () {
  const a = new Bot('Ana', port)
  if (!await a.until('spawn', 15000)) throw new Error(`could not join: ${a.errors}`)
  await sleep(600)
  const s = new Server(a, log)
  const unlocked = new Set()
  a.c.on('unlocked_recipes', (p) => p.recipes?.forEach((r) => unlocked.add(r)))
  await s.ask('place', { x: 22, z: 22, type: 'minecraft:crafting_table' })
  await s.ask('tp', { name: 'Ana', x: 21, z: 23 })
  await sleep(400)
  const [part, of] = (process.env.ONLY ?? '1of1').split('of').map(Number)
  // the same recipe with another colour of glass is the same recipe
  const files = fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.json') && !/_(black|blue|red|brown|cyan|gray|green|light_blue|light_gray|lime|magenta|orange|pink|purple|white|yellow)_stained_glass/.test(f)).sort()
  const done = new Set()
  for (const file of files.filter((_, i) => i % of === part - 1)) {
    const { format_version: _, ...rest } = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
    const [[kind, r]] = Object.entries(rest)
    const cells = kind.endsWith('shaped') ? r.pattern.flatMap((row, y) => [...row].map((k, x) => [y * 3 + x, k === ' ' ? null : r.key[k]]))
      : r.ingredients.flatMap((i) => Array(i.count ?? 1).fill(i)).map((i, n) => [n, i])
    const slots = {}
    const grid = {}
    cells.filter(([, i]) => i).forEach(([cell, i], n) => { slots[n] = /_pull$/.test(i.item) ? [i.item, 1, { 'modularrouters:settings': '{"transfer":"to_router"}' }] : [i.item ?? TAG[i.tag]]; grid[cell] = n })
    const results = [r.result].flat()
    await s.ask('give', { name: 'Ana', clear: true, slots })
    await sleep(120)
    if (!a.open && !await a.openBox(22, 100, 22)) throw new Error('no crafting table')
    const status = await a.craft(r.description.identifier, grid, results.map((_, i) => 9 + i), results.map((x) => x.count ?? 1))
    await sleep(150)
    const { inv } = await s.ask('pockets', { name: 'Ana' })
    const got = Object.values(inv).sort().join()
    // lava buckets leave their bucket behind, as in Java
    const want = [...results.map((x) => `${short(x.item)}x${x.count ?? 1}`), ...(got.includes('bucketx1') && Object.values(slots).some(([i]) => /lava_bucket/.test(i)) ? ['bucketx1'] : [])].sort().join()
    if (status === 'ok' && got === want) { passed++; done.add(r.description.identifier) } else { failed++; console.log(`FAIL ${file}: ${status}, got ${got}, want ${want}`); a.closeBox(); await sleep(400); await s.ask('clear') }
  }
  // Java's advancements: having the main ingredient unlocks the recipe
  const known = [...done].filter((id) => unlocked.has(id)).length
  console.log(`INFO ${known} of the ${done.size} were unlocked by their ingredients`)
  if (known === done.size) passed++; else { failed++; console.log(`FAIL not unlocked: ${[...done].filter((id) => !unlocked.has(id)).slice(0, 8)}`) }
  if (a.errors.length) { failed++; console.log('FAIL', a.errors.slice(0, 3)) }
  console.log(`RESULT ${passed} recipes crafted, ${failed} failed (client)`)
  a.command('/scriptevent test:end x')
  await sleep(300)
}
main().catch((e) => { failed++; console.log('FAIL', e.stack) }).finally(() => process.exit(failed ? 1 : 0))
