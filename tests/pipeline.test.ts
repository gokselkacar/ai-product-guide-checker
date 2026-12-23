import { test, after, before } from 'node:test'
import assert from 'node:assert/strict'
import { z } from 'zod'
import { chromium, type Browser } from 'playwright'
import { capture, type Pair } from '../agent/capture.ts'
import { packet, responseSchema, hosted, infer } from '../agent/model.ts'
import {
  body as imageRequest,
  models,
  selectModels,
  price,
  provider,
  liveProvider,
  checkBudget,
  parseResponse,
} from '../evaluation/vision.ts'
import { byReplay, replaceStep } from '../agent/policy.ts'
import { verify } from '../agent/verify.ts'
import { makeRelease, type Release } from '../demo/fixtures.ts'
import { servePair } from '../demo/host.ts'
import type { Recommendation } from '../src/types.ts'
let browser: Browser
before(async () => {
  browser = await chromium.launch()
})
after(async () => {
  await browser.close()
})
async function inspect(data: Release, fn: (pair: Pair, current: string) => Promise<void> | void) {
  const urls = await servePair(data)
  try {
    const pair = await capture(browser, { ...urls, guide: data.guide, orders: data.orders })
    await fn(pair, urls.current)
  } finally {
    urls.close()
  }
}
// These are adversarial inputs to the deterministic policy. No model is run or scored here.
const proposed = (label: string): Recommendation => ({
  finding: 'rename',
  label,
  step: '3',
  source: 'controls',
  reason: 'Proposed test label.',
})
test('a diagnostic probe does not repair a literal failure and a new browser must read the draft', async () => {
  const d = makeRelease('label', 0, 'Get figures')
  await inspect(d, async (pair, page) => {
    assert.equal(pair.current.originalMatched, false)
    assert.equal(pair.current.file.status, 'passed')
    assert.equal(byReplay(d.guide, pair.current).action, 'uncertain')
    assert.equal(byReplay(d.guide, pair.current, proposed('Wrong action')).proposal, undefined)
    const x = byReplay(d.guide, pair.current, proposed('Get figures'))
    assert.ok(x.proposal)
    const input = { page, orders: d.orders }
    assert.equal((await verify({ ...input, guide: d.guide })).ok, false)
    const v = await verify({ ...input, guide: replaceStep(d.guide, x.proposal) })
    assert.equal(v.ok, true)
    assert.equal(v.file?.rows.length, 7)
  })
})
test('file results veto plausible wording even when the label really changed', async () => {
  const d = makeRelease('mixed')
  await inspect(d, async (pair, page) => {
    const result = byReplay(d.guide, pair.current, proposed(d.newLabel))
    assert.equal(result.action, 'defect')
    assert.equal(result.proposal, undefined)
    const replay = await verify({
      guide: replaceStep(d.guide, 'Choose Download CSV.'),
      page,
      orders: d.orders,
    })
    assert.equal(replay.ok, false)
    assert.equal(replay.file?.issues[0].field, 'region')
  })
})
test('the same comparison can have zero image differences and a failed product outcome', async () => {
  const d = makeRelease('misfile')
  await inspect(d, (p) => {
    assert.equal(p.visual.pixels, 0)
    assert.equal(p.current.originalMatched, true)
    assert.equal(p.current.file.status, 'failed')
    for (const [method, controls, file] of [
      ['pictures', false, false],
      ['controls', true, false],
      ['replay', true, true],
    ] as const) {
      const body = packet(p, d.guide, method),
        visible = JSON.parse(body)
      const schema = z
        .object({ properties: z.object({ source: z.object({ enum: z.array(z.string()) }) }) })
        .parse(responseSchema(body))
      for (const [field, expected] of [
        ['controls', controls],
        ['download', file],
      ] as const) {
        assert.equal(field in visible, expected)
        assert.equal(schema.properties.source.enum.includes(field), expected)
      }
    }
  })
})
test('an invalid original release stops the comparison', async () => {
  const d = makeRelease('misfile')
  const urls = await servePair(d)
  try {
    await assert.rejects(
      () =>
        capture(browser, {
          previous: urls.current,
          current: urls.previous,
          guide: d.guide,
          orders: d.orders,
        }),
      /Baseline invalid/,
    )
  } finally {
    urls.close()
  }
})
test('location is binding only for position-specific instructions', async () => {
  for (const specific of [true, false]) {
    const d = makeRelease('moved', 0, undefined, specific)
    await inspect(d, (p) => {
      assert.equal(p.visual.moved, true)
      assert.equal(p.current.originalMatched, !specific)
      const x = byReplay(d.guide, p.current, undefined, true)
      assert.equal(x.action, specific ? 'revise' : 'keep')
    })
  }
})
test('a reader never guesses among multiple alternatives', async () => {
  const d = makeRelease('ambiguous')
  await inspect(d, (p) => {
    assert.equal(p.current.clicked, null)
    assert.equal(byReplay(d.guide, p.current, proposed(d.alternate)).action, 'uncertain')
  })
})
test('hosted comparison cannot start without an explicit key and small call budget', () => {
  assert.throws(() => hosted('gpt-5-mini', 1, ''))
  for (const n of [0, -1, 1.1, 6, NaN]) assert.throws(() => hosted('gpt-5-mini', n, 'unused'))
})
test('changing the vision model preserves both screenshots and withholds the failed download', async () => {
  const release = makeRelease('mixed')
  await inspect(release, async (pair) => {
    assert.equal(pair.current.file.status, 'failed')
    let inspected = false
    const stop = await infer(
      {
        provider: 'openai',
        model: 'offline',
        digest: 'unscored',
        async run(request) {
          const seen = new Map<string, unknown>()
          const all = selectModels(Object.keys(models)).map((name) => {
            const { model, ...data } = JSON.parse(imageRequest(request, release.guide, name))
            assert.equal(model, models[name].id)
            const api = provider(name)
            if (seen.has(api)) assert.deepEqual(data, seen.get(api))
            seen.set(api, data)
            if (api === 'anthropic') {
              assert.equal(data.messages.length, 1)
              assert.equal(data.messages[0].role, 'user')
              assert.equal(data.messages[0].content.length, 3)
              assert.equal(data.tools, undefined)
              assert.equal(data.output_config.effort, 'high')
              const [text, ...images] = data.messages[0].content
              return {
                role: data.system,
                text: text.text,
                images: images.map((r: { source: { data: string } }) => r.source.data),
                schema: data.output_config.format.schema,
              }
            }
            const [text, ...images] = data.input[0].content
            assert.deepEqual(
              images.map((r: { image_url: string }) => r.image_url),
              request.images.map((i) => 'data:image/png;base64,' + i),
            )
            return {
              role: data.instructions,
              text: text.text,
              images: request.images,
              schema: data.text.format.schema,
            }
          })
          for (const item of all) assert.deepEqual(item, all[0])
          assert.deepEqual(Object.keys(JSON.parse(all[0].text)).sort(), ['guide', 'image'])
          for (const arm of ['controls', 'replay'] as const) {
            const input = packet(pair, release.guide, arm)
            for (const selected of ['sol', 'haiku'] as const)
              assert.throws(
                () => imageRequest({ ...request, input }, release.guide, selected),
                /Only four guide steps/,
              )
          }
          inspected = true
          throw Error('Stop before the network')
        },
      },
      pair,
      release.guide,
      'pictures',
    )
    assert.equal(stop.error, 'Stop before the network')
    assert.equal(inspected, true)
  })
})
test('rejects unselected or repeated models and accounts for cached input without billing reasoning twice', () => {
  for (const names of [[], ['sol', 'sol'], ['other'], ['constructor']])
    assert.throws(() => selectModels(names))
  const usage = {
    input_tokens: 1400,
    output_tokens: 200,
    input_tokens_details: { cached_tokens: 300, cache_write_tokens: 100 },
    output_tokens_details: { reasoning_tokens: 90 },
  }
  assert.equal(price(usage, 'sol'), 0.00428)
  assert.throws(() => price({ ...usage, input_tokens: 100 }, 'luna'))
})
test('one provider per key, with room for a full final completion inside the credit limit', () => {
  assert.throws(() => liveProvider(['luna', 'haiku'], 'unused'), /One provider/)
  for (const name of ['opus', 'luna'] as const)
    assert.throws(() => liveProvider([name], 'unused'), /credential/)
  checkBudget('opus', 0.55)
  assert.throws(() => checkBudget('opus', 0.99), /credit stop/)
  assert.throws(() => checkBudget('haiku', NaN), /credit stop/)
})
test('Claude counts exclude cached input and include thinking, and truncated text is never scored as an answer', () => {
  const data = {
    model: models.sonnet.id,
    stop_reason: 'max_tokens',
    content: [{ type: 'thinking' }, { type: 'text', text: 'partial' }],
    usage: {
      input_tokens: 1000,
      cache_read_input_tokens: 300,
      cache_creation_input_tokens: 100,
      output_tokens: 200,
      output_tokens_details: { thinking_tokens: 90 },
      service_tier: 'standard',
    },
  }
  const reply = parseResponse(data, 'sonnet')
  assert.equal(reply.usage.input_tokens, 1400)
  assert.equal(reply.cost, 0.00428)
  assert.equal(reply.content, '')
  assert.throws(() => parseResponse(data, 'haiku'), /model/)
  assert.throws(() =>
    parseResponse({ ...data, usage: { ...data.usage, service_tier: 'priority' } }, 'sonnet'),
  )
})
test('hosted requests use only the supplied evidence and a failed attempt consumes the cap', async (t) => {
  const d = makeRelease('label')
  await inspect(d, async (pair) => {
    // Stop at the transport boundary. This exercises the actual request builder
    // without a network connection, an API key or a simulated inference result.
    const input = packet(pair, d.guide, 'pictures')
    const images = pair.images.map((b) => b.toString('base64'))
    const client = hosted('gpt-5-mini', 1, 'local-contract-test')
    const stop = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      assert.equal(url, 'https://api.openai.com/v1/responses')
      assert.equal(init.redirect, 'error')
      const body = JSON.parse(String(init.body))
      assert.equal(body.store, false)
      assert.equal(body.text.format.strict, true)
      assert.equal(body.input[0].content[0].text, input)
      assert.deepEqual(body.text.format.schema.properties.source.enum, ['image', 'insufficient'])
      assert.deepEqual(
        body.input[0].content.slice(1).map((item: { image_url: string }) => item.image_url),
        images.map((img) => 'data:image/png;base64,' + img),
      )
      assert.ok(!JSON.stringify(body).includes('local-contract-test'))
      throw new Error('Network transport disabled for the test.')
    })
    await assert.rejects(client.run({ input, images }, 7), /Network transport disabled/)
    await assert.rejects(client.run({ input, images }, 7), /cap reached/)
    assert.equal(stop.mock.callCount(), 1)
  })
})
