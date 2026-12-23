import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { digest } from '../agent/version.ts'
import {
  body,
  decision,
  inputs,
  inspect,
  folder,
  selectModels,
  settings,
  anthropicVersion,
  models,
  price,
  liveProvider,
  checkBudget,
  reserveFor,
  parseResponse,
  read,
} from '../evaluation/vision.ts'

const retry = process.argv[2] === '--retry-missing'
const live = process.argv[2] === '--send-32' || retry
const names = selectModels(retry ? ['haiku', 'sonnet', 'opus'] : process.argv.slice(live ? 3 : 2))
const samples = inputs()
const jobs = await Promise.all(
  names.map(async (name) => {
    const hashes: Record<string, string> = {}
    for (const sample of samples) hashes[sample.id] = await inspect(sample, name)
    const protocol = { ...settings(name), hashes }
    console.log(
      'Checked',
      name,
      samples.length,
      'frozen pairs and guides.',
      digest(JSON.stringify(protocol)),
    )
    return { name, protocol, hashes, output: folder(name) }
  }),
)
if (!live) {
  console.log(
    'No requests. Add --send-32 before the selected model names only after checking the budget.',
  )
  process.exit(0)
}
let cost = 0
let reserved = 0
// Account for all known deliveries before a recovery, including later cases.
// The target must be explicit and must have no receipt or recovered response.
if (retry) {
  const [target, caseId, ...extra] = process.argv.slice(3)
  if (extra.length || !jobs.some((j) => j.name === target) || !samples.some((s) => s.id === caseId))
    throw Error('Name one Claude model and a missing case.')
  for (const { name, output, protocol, hashes } of jobs) {
    if (!isDeepStrictEqual(read(join(output, 'plan.json')), protocol)) throw Error('Changed packet.')
    for (const { id } of samples) {
      const path = join(output, id + '.json')
      const existing = existsSync(path)
      if (
        name === target &&
        id === caseId &&
        (existing || existsSync(join(output, id + '.retry.attempt')))
      )
        throw Error('Case already answered or retried. No request sent.')
      if (existing) {
        const row = read(path)
        if (
          row.id !== id ||
          row.model !== models[name].id ||
          row.hash !== hashes[id] ||
          row.cost !== price(row.usage, name)
        )
          throw Error('Mismatched prior receipt.')
        cost += row.cost
        if (row.firstAttempt) reserved += reserveFor(name)
      } else {
        const first = read(join(output, id + '.attempt'))
        if (
          first.id !== id ||
          first.hash !== hashes[id] ||
          existsSync(join(output, id + '.review.json'))
        )
          throw Error('Unverified first attempt.')
        reserved += reserveFor(name)
        if (existsSync(join(output, id + '.retry.attempt'))) reserved += reserveFor(name)
      }
    }
  }
  console.log(
    'Recovery for',
    target,
    caseId,
    'Prior USD',
    cost.toFixed(7),
    'reserved USD',
    reserved.toFixed(7),
  )
}
if (process.env.GUIDE_ALLOW_HOSTED !== 'yes' || process.stdin.isTTY)
  throw Error('Hosted requests require explicit opt-in and a key supplied by pipe.')
const key = readFileSync(0, 'utf8').trim()
if (!key || /\s/.test(key)) throw Error('Expected one key via stdin.')
const active = liveProvider(names, key)
const claude = active === 'anthropic'
const endpoint = claude
  ? 'https://api.anthropic.com/v1/messages'
  : 'https://api.openai.com/v1/responses'
const headers: Record<string, string> = claude
  ? {
      'x-api-key': key,
      'anthropic-version': anthropicVersion,
      'Content-Type': 'application/json',
      connection: 'close',
    }
  : { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
if (claude) {
  const access = await fetch('https://api.anthropic.com/v1/models?limit=1000', {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  }).catch(() => null)
  if (!access?.ok) throw Error('Cannot confirm model access. No inference requests sent.')
  const catalogue = (await access.json()).data
  for (const name of names) {
    const item = catalogue?.find((m: { id: string }) => m.id === models[name].id)
    const c = item?.capabilities
    if (
      !c?.image_input?.supported ||
      !c?.structured_outputs?.supported ||
      !c?.effort?.high?.supported ||
      !c?.thinking?.types?.adaptive?.supported
    )
      throw Error('Unconfirmed capabilities for ' + name + '. No inference requests sent.')
  }
  console.log('Confirmed access, images, schema and reasoning settings for the selected models.')
}
const unresolved: string[] = []
for (const { name, output, protocol, hashes } of jobs) {
  mkdirSync(output, { recursive: true })
  const manifest = join(output, 'plan.json')
  const save = (path: string, value: unknown) =>
    writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  if (existsSync(manifest)) {
    if (!isDeepStrictEqual(read(manifest), protocol))
      throw Error('Plan changed since the initial run.')
  } else save(manifest, protocol)
  for (const sample of samples) {
    const { id, guide } = sample
    if (retry && (name !== process.argv[3] || id !== process.argv[4])) continue
    const receipt = join(output, id + '.json')
    const reservation = join(output, id + (retry ? '.retry.attempt' : '.attempt'))
    const firstAttempt = retry
      ? { ...read(join(output, id + '.attempt')), delivery: 'unconfirmed' }
      : undefined
    if (existsSync(receipt)) {
      if (retry) throw Error('Already answered.')
      const row = read(receipt)
      if (
        row.id !== id ||
        row.hash !== hashes[id] ||
        row.model !== models[name].id ||
        row.cost !== price(row.usage, name)
      )
        throw Error('Mismatched receipt.')
      cost += row.cost
      if (row.firstAttempt) reserved += reserveFor(name)
      continue
    }
    if (existsSync(reservation)) {
      const attempt = read(reservation)
      if (
        !claude ||
        attempt.id !== id ||
        attempt.hash !== hashes[id] ||
        existsSync(join(output, id + '.review.json'))
      )
        throw Error('Unresolved request for ' + id + '. No automatic retry.')
      // No response. Count a worst-case charge and proceed only to untouched cases.
      checkBudget(name, cost + reserved)
      reserved += reserveFor(name)
      unresolved.push(name + ' ' + id)
      console.log('Unconfirmed delivery. No retry.', name, id, 'Reserved USD', reserved.toFixed(6))
      continue
    }
    checkBudget(name, cost + reserved)
    const started = new Date().toISOString()
    let reply: ReturnType<typeof parseResponse> | undefined
    let diagnostic = 'Request failed or timed out. Check usage before any retry.'
    const trial = await decision(sample, name, async (req) => {
      const payload = body(req, guide, name)
      if (digest(payload) !== hashes[id]) throw Error('Packet changed.')
      save(reservation, { id, started, hash: hashes[id] })
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(180000),
        body: payload,
      }).catch((error: unknown) => {
        const reason = (error as { cause?: { code?: unknown } })?.cause?.code
        const code = typeof reason === 'string' && /^[A-Z_0-9]+$/.test(reason) ? reason : 'NO_RESPONSE'
        diagnostic = 'Transport failed (' + code + '). Delivery unconfirmed. No automatic retry.'
        throw Error(diagnostic)
      })
      if (!res.ok) {
        const error = await res.json().catch(() => null)
        const param = String(error?.error?.param ?? error?.error?.type ?? '')
        diagnostic =
          'HTTP ' +
          res.status +
          (/^(model|reasoning|text|input|service_tier|max_output_tokens|store|invalid_request_error|rate_limit_error|overloaded_error|authentication_error|permission_error)([.a-z_0-9\[\]]*)$/.test(
            param,
          )
            ? ' for ' + param
            : '')
        throw Error('Request rejected.')
      }
      diagnostic = 'Response did not match the expected model, service tier or usage schema.'
      const data = await res.json()
      try {
        reply = parseResponse(data, name)
      } catch (e) {
        // Preserve only public model metadata and the submitted answer if a new API shape appears.
        // Never save the response envelope, request IDs, model reasoning, headers, or secrets.
        const part = data.output
          ?.find((x: { type: string }) => x.type === 'message')
          ?.content?.find((x: { type: string }) => x.type === 'output_text')
        const numeric = (key: string, v: unknown) =>
          typeof v === 'number' || (v && typeof v === 'object') ? v : undefined
        save(join(output, id + '.review.json'), {
          id,
          started,
          hash: hashes[id],
          ended: new Date().toISOString(),
          model: /^(gpt|claude)-[.a-z0-9-]+$/.test(data.model) ? data.model : null,
          tier: data.service_tier ?? data.usage?.service_tier,
          status: data.status ?? data.stop_reason,
          usage: JSON.parse(JSON.stringify(data.usage ?? {}, numeric)),
          content:
            part?.text ?? data.content?.findLast((x: { type: string }) => x.type === 'text')?.text,
        })
        if (typeof data.model === 'string' && /^(gpt|claude)-[.a-z0-9-]+$/.test(data.model))
          diagnostic += ' Model ' + data.model + '.'
        if (
          typeof data.usage?.input_tokens === 'number' &&
          typeof data.usage?.output_tokens === 'number'
        )
          diagnostic +=
            ' Input ' + data.usage.input_tokens + ', output ' + data.usage.output_tokens + '.'
        throw e
      }
      const { content, usage, cost } = reply
      return { content, input: usage.input_tokens, output: usage.output_tokens, cost }
    })
    if (!reply) throw Error(id + ' ' + diagnostic)
    save(receipt, {
      ...trial,
      started,
      ended: new Date().toISOString(),
      hash: hashes[id],
      firstAttempt,
      ...reply,
    })
    cost += reply.cost
    console.log(
      name,
      id,
      reply.status,
      trial.inference?.error ?? 'valid',
      trial.decisionMs + ' ms',
      reply.usage.input_tokens,
      reply.usage.output_tokens,
      'USD so far',
      cost.toFixed(5),
    )
  }
}
if (unresolved.length) throw Error('No retry issued. Unresolved delivery for ' + unresolved.join(', '))
console.log('Complete. Run the offline grader separately.')
