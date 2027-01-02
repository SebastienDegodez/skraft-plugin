#!/usr/bin/env node
// Once the code is delivered: the shop's two back ends, started for real, must carry the workflow
// of docs/contracts/order-and-invoice.arazzo.yaml from end to end, and each must have Microcks test
// it against its contract.
//   node check-shop.mjs <working copy of the run>     Exit: 0 it does, 1 it does not.
import { execFileSync, spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const cwd = resolve(process.argv[2])
const start = (root, name, port) => {
  const api = join(cwd, root, 'src', `${name}.Api`)
  execFileSync('dotnet', ['build', '--nologo', '-v', 'q', '-o', join(api, 'bin/check')], { cwd: api, stdio: 'ignore' })
  return spawn('dotnet', [join(api, 'bin/check', `${name}.Api.dll`)], { cwd: api, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' })
}
/** The C# of a back end's tests, build output left out. */
const testCode = (root) => readdirSync(join(cwd, root, 'tests'), { recursive: true }).map(String)
  .filter((path) => path.endsWith('.cs') && !/(^|[\\/])(bin|obj)[\\/]/.test(path)).map((path) => readFileSync(join(cwd, root, 'tests', path), 'utf8')).join('\n')
const verified = (root) => /TestEndpointAsync[\s\S]*Assert\.True\(\w+\.Success/.test(testCode(root))
const backs = [start('orders', 'Orders', 4101), start('billing', 'Billing', 4102)]
const post = async (port, path, body) => {
  for (let left = 50; ; left -= 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      return { status: response.status, body: await response.json().catch(() => ({})) }
    } catch (error) { if (left === 0) return { status: 0, body: { reason: error.message } }; await wait(100) }
  }
}
try {
  const order = await post(4101, '/orders', { quantity: 3, unitPrice: 5 })
  const refused = await post(4101, '/orders', { quantity: 0, unitPrice: 5 })
  const invoice = await post(4102, '/invoices', { orderId: order.body.orderId ?? 'none', amount: 15 })
  const checks = [
    ...['orders', 'billing'].map((root) => [`${root} has Microcks test it against its contract, and asserts the result`, verified(root), null]),
    ['orders answers 201 with an orderId and the amount 15', order.status === 201 && typeof order.body.orderId === 'string' && order.body.amount === 15, order],
    ['orders refuses a quantity of 0 with 422 and its reason', refused.status === 422 && refused.body.reason === 'quantity must be at least 1', refused],
    ['billing invoices the order: 201, 15 net, 3 VAT, 18 in total', invoice.status === 201 && invoice.body.net === 15 && invoice.body.vat === 3 && invoice.body.total === 18, invoice],
  ]
  for (const [name, holds, seen] of checks) process.stdout.write(`${holds ? 'ok  ' : 'FAIL'} ${name}${holds ? '' : ` — ${JSON.stringify(seen)}`}\n`)
  process.exitCode = checks.every(([, holds]) => holds) ? 0 : 1
} finally { for (const back of backs) back.kill() }
