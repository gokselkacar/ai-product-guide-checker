// One frozen, screenshot-only extension. The local server never imports this module.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { z } from 'zod'
import { unreached } from '../agent/contract.ts'
import {
  type Client,
  type Request,
  infer,
  promptVersion,
  responseSchema,
  role,
} from '../agent/model.ts'
import { digest, root } from '../agent/version.ts'
import type { Pair } from '../agent/capture.ts'
import type { Cue, Guide } from '../src/types.ts'
import { fingerprint } from './freeze.ts'
import { predict } from './trial.ts'

export const models = {
  sol: { id: 'gpt-6.2-sol', input: 2, cached: 0.1, write: 2.5, output: 10 },
  terra: { id: 'gpt-6.1-terra', input: 1, cached: 0.05, write: 1.25, output: 5 },
  luna: { id: 'gpt-6-luna', input: 0.1, cached: 0.01, write: 0.125, output: 0.5 },
  haiku: { id: 'claude-haiku-5-5', input: 0.1, cached: 0.01, write: 0.125, output: 0.5 },
  sonnet: { id: 'claude-sonnet-5-6', input: 2, cached: 0.1, write: 2.5, output: 10 },
  opus: { id: 'claude-opus-5-6', input: 4, cached: 0.2, write: 5, output: 20 },
} as const
export type Model = keyof typeof models
export const provider = (name: Model) =>
  models[name].id.startsWith('claude-') ? 'anthropic' : 'openai'
export const anthropicVersion = '2026-10-21'
export function selectModels(names: string[]): Model[] {
  if (
    !names.length ||
    new Set(names).size !== names.length ||
    names.some((n) => !Object.hasOwn(models, n))
  )
    throw Error(
      'Specify each requested model once. Supported names are ' + Object.keys(models).join(', ') + '.',
    )
  return names as Model[]
}
export function liveProvider(names: Model[], key: string) {
  const active = provider(names[0])
  if (names.some((name) => provider(name) !== active)) throw Error('One provider per live invocation.')
  if (active === 'anthropic' ? !key.startsWith('sk-ant-') : !key.startsWith('sk-proj-'))
    throw Error('Wrong credential type for this provider.')
  return active
}
// The pinned packets contain 672 visual tokens and a short guide and schema.
// Reserve more than 8,000 input tokens at the write rate plus a full completion.
export function reserveFor(name: Model) {
  const rate = models[name]
  return (8192 * rate.write + config.max_output_tokens * rate.output) / 1e6
}
export function checkBudget(name: Model, spent: number) {
  const claude = provider(name) === 'anthropic'
  const reserve = reserveFor(name)
  if (!Number.isFinite(spent) || spent < 0 || spent + reserve >= (claude ? 1 : 2))
    throw Error('Conservative credit stop reached.')
}
export const folder = (name: Model) => join(study, name + '-pictures')
const model = models.sol.id
export const config = {
  model,
  service_tier: 'default',
  store: false,
  reasoning: { effort: 'high' },
  max_output_tokens: 4096,
} as const
export const study = join(root, 'artifacts', 'evaluation')
export const source = join(study, 'indexed-4b')
export const ids = Array.from({ length: 32 }, (_, i) => 'R' + String(i + 1).padStart(2, '0'))
const version = '925cc4e48c8b5badf7c7dc1c909ccc03bed0492b0d715480ccc61105c318085b'
const corpus = 'd9d7a6433a2fdfa15cfaa560ed6808efd6277e24f50153d7efce4e14abed2fc1'
export const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'))
// The byte-frozen evaluator only types its two original providers. Its hosted
// path copies the literal tag unchanged. Keep the new tag in every receipt.
const identity = (name: Model) => ({
  provider: provider(name) as Client['provider'],
  model: models[name].id,
  digest: 'hosted:' + models[name].id,
})
export const plan = {
  inputHash: version,
  corpus,
  promptVersion,
  config,
  method: 'pictures',
  round: 1,
  ids,
}

export const settings = (name: Model) =>
  provider(name) === 'anthropic'
    ? {
        ...plan,
        apiVersion: anthropicVersion,
        config: {
          model: models[name].id,
          service_tier: 'standard_only',
          max_tokens: config.max_output_tokens,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'high' },
        },
      }
    : { ...plan, config: { ...config, model: models[name].id } }
export function inputs() {
  const frozen = read(join(source, 'freeze.json'))
  if (
    fingerprint() !== version ||
    frozen.inputHash !== version ||
    frozen.role !== role ||
    frozen.promptVersion !== promptVersion
  )
    throw Error('Frozen source, prompt or answer table changed.')
  const blank = { controls: [], originalMatched: false, clicked: null, file: unreached('Withheld') }
  const examples = ids.map((id) => {
    const dir = join(source, id)
    const { guide, timeline } = read(join(dir, 'input.json')) as { guide: Guide; timeline: Cue[] }
    const pair: Pair = {
      images: [readFileSync(join(dir, 'previous.png')), readFileSync(join(dir, 'current.png'))],
      previous: blank,
      current: blank,
      visual: { pixels: 0, fraction: 0, before: null, after: null, moved: false },
    }
    return { id, guide, timeline, pair }
  })
  const manifest = examples.map(({ id, guide, pair }) => [id, guide.steps, ...pair.images.map(digest)])
  if (digest(JSON.stringify(manifest)) !== corpus)
    throw Error('Unexpected images or guide. No data sent.')
  return examples
}
type Sample = ReturnType<typeof inputs>[number]

export function body(request: Request, guide: Guide, name: Model) {
  const { input, images } = request
  if (
    input !== JSON.stringify({ guide: guide.steps, image: 'Old then new. Both before click.' }) ||
    images.length !== 2
  )
    throw Error('Only four guide steps and two screenshots are allowed.')
  for (const data of images) {
    const im = PNG.sync.read(Buffer.from(data, 'base64'))
    if (im.width !== 654 || im.height !== 368) throw Error('Image size changed.')
  }
  const protocol = settings(name)
  if ('apiVersion' in protocol) {
    const settings = protocol.config
    return JSON.stringify({
      ...settings,
      system: role,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: input },
            ...images.map((data) => ({
              type: 'image',
              source: { type: 'base64', media_type: 'image/png', data },
            })),
          ],
        },
      ],
      output_config: {
        ...settings.output_config,
        format: { type: 'json_schema', schema: responseSchema(input) },
      },
    })
  }
  return JSON.stringify({
    ...settings(name).config,
    instructions: role,
    input: [
      {
        role: 'user',
        content: [
          { type: 'input_text', text: input },
          ...images.map((i) => ({
            type: 'input_image',
            image_url: 'data:image/png;base64,' + i,
            detail: 'high',
          })),
        ],
      },
    ],
    text: {
      format: {
        type: 'json_schema',
        name: 'guide_check',
        strict: true,
        schema: responseSchema(input),
      },
    },
  })
}

// Intercept only the serialized packet at the client boundary. No answer is returned or graded.
export async function inspect(sample: Sample, name: Model) {
  let hash = ''
  const client: Client = {
    ...identity(name),
    async run(req) {
      hash = digest(body(req, sample.guide, name))
      throw Error('Offline inspection')
    },
  }
  await infer(client, sample.pair, sample.guide, 'pictures')
  if (!hash) throw Error('Failed to prepare request.')
  return hash
}

const tokens = z.number().int().nonnegative()
const usageSchema = z.object({
  input_tokens: tokens,
  output_tokens: tokens,
  input_tokens_details: z
    .object({ cached_tokens: tokens.default(0), cache_write_tokens: tokens.default(0) })
    .default({ cached_tokens: 0, cache_write_tokens: 0 }),
  output_tokens_details: z
    .object({ reasoning_tokens: tokens.default(0) })
    .default({ reasoning_tokens: 0 }),
})
export type Usage = z.infer<typeof usageSchema>
export function price(usage: Usage, name: Model) {
  const { cached_tokens: cached, cache_write_tokens: written } = usage.input_tokens_details
  const regular = usage.input_tokens - cached - written
  if (
    regular < 0 ||
    usage.input_tokens > (provider(name) === 'anthropic' ? 8192 : 272000) ||
    usage.output_tokens > config.max_output_tokens
  )
    throw Error('Unexpected usage. Check rates.')
  // Standard USD per million tokens. Reasoning is included in output_tokens.
  const rate = models[name]
  return (
    (regular * rate.input +
      cached * rate.cached +
      written * rate.write +
      usage.output_tokens * rate.output) /
    1e6
  )
}
const response = z.object({
  model: z.string(),
  status: z.string(),
  service_tier: z.literal('default'),
  usage: usageSchema,
  output: z.array(
    z.object({
      type: z.string(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ),
})
const message = z.object({
  model: z.string(),
  stop_reason: z.string(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  usage: z.object({
    input_tokens: tokens,
    output_tokens: tokens,
    service_tier: z.literal('standard'),
    cache_creation_input_tokens: tokens.default(0),
    cache_read_input_tokens: tokens.default(0),
    cache_creation: z.object({ ephemeral_1h_input_tokens: z.literal(0).optional() }).nullish(),
    output_tokens_details: z.object({ thinking_tokens: tokens.optional() }).nullish(),
    speed: z.literal('standard').nullish(),
    inference_geo: z.literal('global').nullish(),
  }),
})
export function parseResponse(raw: unknown, name: Model) {
  if (provider(name) === 'anthropic') {
    const { model, stop_reason: status, content: blocks, usage: u } = message.parse(raw)
    if (model !== models[name].id) throw Error('Unexpected model.')
    // Claude's input counter excludes cache reads and writes. The common
    // ledger uses total input, with each discounted subset reported once.
    const usage: Usage = {
      input_tokens: u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens,
      output_tokens: u.output_tokens,
      input_tokens_details: {
        cached_tokens: u.cache_read_input_tokens,
        cache_write_tokens: u.cache_creation_input_tokens,
      },
      output_tokens_details: { reasoning_tokens: u.output_tokens_details?.thinking_tokens ?? 0 },
    }
    const content =
      status === 'end_turn' ? (blocks.findLast((c) => c.type === 'text')?.text ?? '') : ''
    return { model, status, service_tier: u.service_tier, usage, content, cost: price(usage, name) }
  }
  const { model, status, service_tier, usage, output } = response.parse(raw)
  if (model !== models[name].id) throw Error('Unexpected model.')
  const text = output
    .find((m) => m.type === 'message')
    ?.content?.find((c) => c.type === 'output_text')?.text
  const content = status === 'completed' ? (text ?? '') : ''
  return { model, status, service_tier, usage, content, cost: price(usage, name) }
}

export async function decision(sample: Sample, name: Model, run: Client['run']) {
  const { id, pair, guide, timeline } = sample
  const result = await predict({ ...identity(name), run }, pair, guide, timeline, 'pictures')
  return { id, ...result }
}
