// CLRouter (formerly Gadia) client. The API is OpenAI-compatible: https://clrouter.ai/docs
// The key stays in the Worker. Nothing here may be imported by the page.
export const baseUrl = 'https://api.clrouter.ai/v1'
export const defaultModel = 'plexus/gpt-sol'

// Routing and billing details CLRouter adds to every answer, errors included.
export type Plexus = {
  request_id?: string
  executed_model?: string
  downgraded?: boolean
  substituted?: boolean
  cost_won?: number
  budget_remaining_won?: number
  budget_status?: string
  budget_remaining_tokens_est?: number
}
export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }
export type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }
export type Tool = {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}
export type ChatRequest = {
  model?: string
  messages: ChatMessage[]
  tools?: Tool[]
  tool_choice?: 'auto' | 'none' | 'required'
  parallel_tool_calls?: boolean
  max_tokens?: number
  temperature?: number
  // Team keys need an end-user id on every request.
  user?: string
}
export type ChatResult = {
  content: string
  toolCalls: ToolCall[]
  finish: string
  model: string
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number }
  plexus: Plexus
}
export type Model = {
  id: string
  label?: string
  provider?: string
  tier?: string | null
  band?: string
  context_window?: number | null
  tools?: boolean
  vision?: boolean
  output_modality?: string
}

export class RouterError extends Error {
  name = 'RouterError'
  constructor(
    message: string,
    // 0 when no answer arrived at all.
    public status: number,
    public code: string,
    public plexus: Plexus = {},
  ) {
    super(message)
  }
}

export type Options = {
  // Longest time for the whole call, waits and retries included.
  budgetMs?: number
  // Longest time for one attempt.
  attemptMs?: number
  attempts?: number
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<unknown>
  now?: () => number
}

// Retry-After is given in seconds; an HTTP date is accepted as well.
export function retryAfter(value: string | null, now: number) {
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(value)
  return Number.isNaN(date) ? null : Math.max(0, date - now)
}

// 429 waits for Retry-After, 502 and 503 back off briefly. Every other error is final:
// a wrong request, a missing model or an empty budget (402) does not get better by repeating.
async function call<T>(key: string, path: string, body: unknown, o: Options = {}): Promise<T> {
  const send = o.fetch ?? fetch,
    now = o.now ?? Date.now,
    sleep = o.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)))
  const budget = o.budgetMs ?? 25000,
    attempts = o.attempts ?? 3,
    started = now()
  let failure = new RouterError('CLRouter did not answer', 0, 'network_error')
  for (let attempt = 0; attempt < attempts; attempt++) {
    const left = budget - (now() - started)
    if (left <= 0) break
    let wait = 500 * 2 ** attempt
    try {
      const res = await send(baseUrl + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: 'Bearer ' + key,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(Math.min(o.attemptMs ?? 20000, left)),
      })
      const data = (await res.json().catch(() => null)) as
        (T & { error?: { message?: string; code?: string; type?: string }; plexus?: Plexus }) | null
      if (res.ok && data && !data.error) return data
      failure = new RouterError(
        data?.error?.message ?? 'CLRouter answered ' + res.status,
        res.status,
        data?.error?.code ?? data?.error?.type ?? 'http_' + res.status,
        data?.plexus ?? { request_id: res.headers.get('x-plexus-request-id') ?? undefined },
      )
      if (res.status === 429) wait = retryAfter(res.headers.get('retry-after'), now()) ?? wait * 2
      else if (res.status !== 502 && res.status !== 503) throw failure
    } catch (error) {
      if (error instanceof RouterError) throw error
      // A timeout or a dropped connection.
      failure = new RouterError(error instanceof Error ? error.name : 'network error', 0, 'network_error')
    }
    // No point in waiting longer than the visitor will.
    if (attempt === attempts - 1 || now() - started + wait >= budget) break
    await sleep(wait)
  }
  throw failure
}

type Completion = {
  model?: string
  choices?: {
    message?: { content?: string | null; tool_calls?: ToolCall[] }
    finish_reason?: string
  }[]
  usage?: Partial<ChatResult['usage']>
  plexus?: Plexus
}

export async function chat(key: string, request: ChatRequest, options?: Options): Promise<ChatResult> {
  const data = await call<Completion>(key, '/chat/completions', { model: defaultModel, ...request }, options)
  const choice = data.choices?.[0]
  if (!choice?.message) throw new RouterError('CLRouter sent no message', 502, 'empty_answer', data.plexus)
  return {
    content: choice.message.content ?? '',
    toolCalls: choice.message.tool_calls ?? [],
    finish: choice.finish_reason ?? '',
    model: data.model ?? '',
    usage: {
      prompt_tokens: data.usage?.prompt_tokens ?? 0,
      completion_tokens: data.usage?.completion_tokens ?? 0,
      total_tokens: data.usage?.total_tokens ?? 0,
    },
    plexus: data.plexus ?? {},
  }
}

// The models this key may name. The list is a guide: permission is decided on each call.
export async function models(key: string, options?: Options) {
  return (await call<{ data?: Model[] }>(key, '/models', undefined, options)).data ?? []
}
