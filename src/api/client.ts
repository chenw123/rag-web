import { ElMessage } from 'element-plus'
import { appStore } from '@/store/appStore'

/**
 * 构造统一鉴权请求头（对接 rag-service ServiceAuthInterceptor）
 */
export function buildHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-User-Id': appStore.userId,
    'X-User-Role': appStore.userRole,
    ...extra
  }
  if (appStore.serviceKey) {
    headers['X-Service-Key'] = appStore.serviceKey
  }
  return headers
}

/**
 * 统一 JSON 接口请求封装，自动解包 ApiResponse<T> 并提示错误
 */
export async function apiRequest<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const resp = await fetch(url, {
    ...options,
    headers: buildHeaders((options.headers as Record<string, string>) || {})
  })
  const json = await resp.json().catch(() => ({ code: resp.status, message: resp.statusText }))
  if (!resp.ok || json.code !== 200) {
    const msg = json.message || `请求失败 (HTTP ${resp.status})`
    ElMessage.error(msg)
    throw new Error(msg)
  }
  return json.data as T
}

/**
 * 流式 SSE 请求封装（兼容 rag-service 的 rewrite / tool_call / tool_result / steer_applied / citations / delta / done 事件）
 */
export async function streamSse(
  url: string,
  body: Record<string, any>,
  onEvent: (event: string, data: any) => void
): Promise<void> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body)
  })
  if (!resp.ok || !resp.body) {
    throw new Error(`流式请求失败 (HTTP ${resp.status})`)
  }
  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let currentEvent = 'message'

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        const dataStr = line.slice(5).trim()
        if (!dataStr) continue
        try {
          onEvent(currentEvent, JSON.parse(dataStr))
        } catch {
          onEvent(currentEvent, dataStr)
        }
      }
    }
  }
}
