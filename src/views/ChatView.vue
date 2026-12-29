<template>
  <div class="chat-layout">
    <!-- 左栏：持久化历史会话列表 + 会话高级控制 -->
    <div class="session-pane">
      <div class="pane-head">
        <el-button type="primary" style="width:100%;margin-bottom:8px" @click="startNewSession">+ 新建对话</el-button>
        <el-input
          v-model="sessionSearch"
          size="small"
          clearable
          placeholder="搜索历史会话..."
          @input="loadMeta"
        />
      </div>
      <div class="session-list">
        <div
          v-for="s in sessions"
          :key="s.session_id"
          class="session-item"
          :class="{ active: s.session_id === currentSessionId }"
          @click="selectSession(s.session_id)"
        >
          <div class="session-title">{{ (s.first_question || s.session_id).slice(0, 26) }}</div>
          <div class="session-meta">
            <span>{{ s.turns }} 轮</span>
            <el-button link type="danger" size="small" @click.stop="deleteSession(s.session_id)">删除</el-button>
          </div>
        </div>
        <el-empty v-if="!sessions.length" description="暂无历史会话" :image-size="56" />
      </div>
      <div v-if="currentSessionId" class="session-actions">
        <el-button size="small" @click="compactCurrentSession">压缩上下文</el-button>
        <el-button size="small" @click="exportMarkdown">导出 MD</el-button>
      </div>
    </div>

    <!-- 中栏：多模式对话（RAG / ReAct Agent / 多 Agent 协作）+ Steer 追加指令 -->
    <div class="chat-main">
      <div class="chat-toolbar">
        <el-radio-group v-model="mode" size="small">
          <el-radio-button value="rag">普通 RAG</el-radio-button>
          <el-radio-button value="agent">ReAct Agent</el-radio-button>
          <el-radio-button value="multi">多 Agent 协作</el-radio-button>
        </el-radio-group>
        <div class="toolbar-filters">
          <el-select v-model="selectedSkillId" size="small" clearable placeholder="挂载技能 (可选)" style="width:155px">
            <el-option v-for="sk in skills" :key="sk.id" :label="`${sk.icon || '🧩'} ${sk.name}`" :value="sk.id" />
          </el-select>
          <el-select v-model="folderFilter" size="small" clearable placeholder="全部目录" style="width:140px">
            <el-option v-for="f in folders" :key="f.folder" :label="`${f.folder} (${f.doc_count})`" :value="f.folder" />
          </el-select>
          <el-input v-model="tagsInput" size="small" placeholder="标签(逗号分隔)" style="width:140px" clearable />
          <el-popover placement="bottom" :width="260" trigger="click">
            <template #reference><el-button size="small">检索参数</el-button></template>
            <el-form label-position="top" size="small">
              <el-form-item label="Top N (rerankTopN)"><el-input-number v-model="retrieval.rerankTopN" :min="1" :max="20" /></el-form-item>
              <el-form-item label="相似度阈值 (scoreThreshold)"><el-input-number v-model="retrieval.scoreThreshold" :min="0" :max="1" :step="0.05" /></el-form-item>
              <el-checkbox v-model="retrieval.expandToParent">命中子块回溯完整父块</el-checkbox>
              <el-checkbox v-model="retrieval.enableQueryRewrite">多轮自动问题改写</el-checkbox>
            </el-form>
          </el-popover>
        </div>
      </div>

      <div ref="msgBoxRef" class="msg-list">
        <div v-if="!messages.length" class="welcome-box">
          <h3>企业知识库智能问答台</h3>
          <p>支持混合检索 + Rerank 精排、章节级原文高亮定位、ReAct 多步推理与多 Agent 并行协作。</p>
        </div>

        <div v-for="(m, idx) in messages" :key="idx" class="turn-block">
          <div class="user-bubble">
            <div class="bubble-text">{{ m.question }}</div>
            <div v-if="m.id" class="bubble-ops">
              <el-button link size="small" @click="forkFromMessage(m.id)">从此分支 (Fork)</el-button>
              <el-button link size="small" type="warning" @click="rewindToMessage(m.id)">回滚到此 (Rewind)</el-button>
            </div>
          </div>

          <div class="bot-bubble">
            <div v-if="m.rewritten" class="rewrite-chip">改写检索词：{{ m.rewritten }}</div>
            <!-- Agent 工具调用轨迹 -->
            <el-collapse v-if="m.traces && m.traces.length" class="trace-collapse">
              <el-collapse-item :title="`Agent 推理过程（共 ${m.traces.length} 步工具调用）`">
                <div v-for="(t, ti) in m.traces" :key="ti" class="trace-row">
                  <strong>#{{ t.step }} {{ t.toolName }}</strong>
                  <span v-if="t.durationMs !== undefined" class="trace-ms">({{ t.durationMs }}ms)</span>
                  <div class="trace-sub">参数：{{ t.arguments }}</div>
                  <div v-if="t.resultSummary" class="trace-sub">结果：{{ t.resultSummary }}</div>
                </div>
              </el-collapse-item>
            </el-collapse>

            <!-- 多 Agent 子报告 -->
            <el-collapse v-if="m.subAgents && m.subAgents.length" class="trace-collapse">
              <el-collapse-item :title="`多 Agent 并行协作（${m.subAgents.length} 个子智能体）`">
                <div v-for="(sa, si) in m.subAgents" :key="si" class="trace-row">
                  <strong>{{ sa.agentName }}：{{ sa.subtask }}</strong>
                  <div class="trace-sub">{{ sa.answer }}</div>
                </div>
              </el-collapse-item>
            </el-collapse>

            <div class="markdown-body" v-html="renderMd(m.answer || (streaming && idx === messages.length - 1 ? '思考与检索中...' : ''))"></div>

            <div class="bot-footer">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <span v-if="m.meta" class="meta-text">{{ m.meta }}</span>
                <div v-if="m.answer" style="display:flex;gap:4px">
                  <el-button
                    size="small"
                    :type="m.feedback === 1 ? 'success' : 'default'"
                    plain
                    @click="submitFeedback(m, 1)"
                  >👍 有帮助</el-button>
                  <el-button
                    size="small"
                    :type="m.feedback === -1 ? 'danger' : 'default'"
                    plain
                    @click="submitFeedback(m, -1)"
                  >👎 需改进</el-button>
                </div>
              </div>
              <div v-if="m.citations && m.citations.length" class="cit-chips">
                <el-tag
                  v-for="c in m.citations"
                  :key="c.index"
                  size="small"
                  effect="plain"
                  class="cit-tag"
                  @click="inspectCitation(c)"
                >
                  [{{ c.index }}] {{ c.docTitle }} · {{ c.chapterPath }}
                </el-tag>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 运行中 Steer 追加指令条（仅在 Agent 流式运行期间展示） -->
      <div v-if="streaming && mode === 'agent' && currentSessionId" class="steer-bar">
        <el-input v-model="steerInput" size="small" placeholder="Agent 正在推理中，可在此实时追加补充要求 (Steer)..." @keyup.enter="sendSteer" />
        <el-button size="small" type="warning" @click="sendSteer">追加指令</el-button>
      </div>

      <!-- 底部输入区：临时附件 + 语音输入 + 发送 -->
      <div class="composer">
        <div class="composer-tools">
          <input ref="attachInputRef" type="file" style="display:none" @change="onUploadAttachment" />
          <el-button size="small" @click="attachInputRef?.click()">📎 临时附件</el-button>
          <el-button size="small" :type="recording ? 'danger' : 'default'" @click="toggleVoice">
            {{ recording ? '⏹ 停止录音' : '🎙 语音提问' }}
          </el-button>
          <el-tag
            v-for="(att, i) in tempAttachments"
            :key="att.id"
            size="small"
            closable
            @close="tempAttachments.splice(i, 1)"
          >
            {{ att.fileName }}
          </el-tag>
        </div>
        <div class="composer-row">
          <el-input
            v-model="question"
            type="textarea"
            :rows="2"
            resize="none"
            placeholder="输入问题，按 Ctrl+Enter 发送..."
            @keydown.ctrl.enter.prevent="sendQuestion"
          />
          <el-button type="primary" :loading="streaming" style="height: 54px; width: 96px" @click="sendQuestion">
            发送
          </el-button>
        </div>
      </div>
    </div>

    <!-- 右栏：WeKnora 风格常驻原文高亮定位面板 -->
    <div class="source-pane">
      <div class="pane-head">
        <strong>引用出处与原文定位</strong>
      </div>
      <div class="source-body">
        <div v-if="activeSource">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px">
            <div class="source-title" style="margin:0">《{{ activeSource.docTitle }}》</div>
            <el-radio-group v-if="activeSource.fileExt === 'pdf' && activeSource.previewUrl" v-model="sourceViewMode" size="small" @change="onSourceModeChange">
              <el-radio-button value="text">文本定位</el-radio-button>
              <el-radio-button value="pdf">PDF 原页</el-radio-button>
            </el-radio-group>
          </div>
          <div class="source-path">
            {{ activeSource.chapterPath || '正文' }}
            <span v-if="activeSource.pageNumber"> · 第 {{ activeSource.pageNumber }} 页</span>
          </div>

          <div v-if="sourceViewMode === 'pdf' && activeSource.fileExt === 'pdf'" style="margin-top:8px">
            <div v-if="pdfLoading" style="padding:20px;text-align:center;color:#64748b;font-size:12px">正在加载原 PDF 第 {{ activeSource.pageNumber || 1 }} 页...</div>
            <iframe
              v-else-if="pdfBlobUrl"
              :src="`${pdfBlobUrl}#page=${activeSource.pageNumber || 1}`"
              style="width:100%;height:520px;border:1px solid #e2e8f0;border-radius:6px;background:#fff"
            ></iframe>
          </div>

          <template v-else>
            <div v-if="activeSource.prevContent" class="ctx-block muted">
              <div class="ctx-label">上一段</div>
              {{ activeSource.prevContent }}
            </div>
            <div class="ctx-block highlight">
              <div class="ctx-label">命中原文片段</div>
              {{ activeSource.content }}
            </div>
            <div v-if="activeSource.nextContent" class="ctx-block muted">
              <div class="ctx-label">下一段</div>
              {{ activeSource.nextContent }}
            </div>
            <el-collapse v-if="activeSource.parentContent" style="margin-top:10px">
              <el-collapse-item title="展开所属完整父块章节">
                <div class="ctx-block">{{ activeSource.parentContent }}</div>
              </el-collapse-item>
            </el-collapse>
          </template>
        </div>
        <el-empty v-else description="点击回答中的 [1] 引用标签即可在此高亮定位原文或预览 PDF 原页" :image-size="64" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { marked } from 'marked'
import { appStore } from '@/store/appStore'
import { apiRequest, buildHeaders, streamSse } from '@/api/client'

const route = useRoute()
const mode = ref<'rag' | 'agent' | 'multi'>('rag')
const question = ref('')
const steerInput = ref('')
const streaming = ref(false)
const recording = ref(false)
const currentSessionId = ref('')
const sessionSearch = ref('')
const sessions = ref<any[]>([])
const messages = ref<any[]>([])
const folders = ref<any[]>([])
const skills = ref<any[]>([])
const selectedSkillId = ref((route.query.skillId as string) || '')
const folderFilter = ref('')
const tagsInput = ref('')
const tempAttachments = ref<Array<{ id: string; fileName: string }>>([])
const activeSource = ref<any>(null)
const sourceViewMode = ref<'text' | 'pdf'>('text')
const pdfBlobUrl = ref('')
const pdfLoadedDocId = ref('')
const pdfLoading = ref(false)
const msgBoxRef = ref<HTMLElement | null>(null)
const attachInputRef = ref<HTMLInputElement | null>(null)

const retrieval = ref({
  vectorTopK: 20,
  keywordTopK: 20,
  rerankTopN: 6,
  scoreThreshold: 0.35,
  rrfK: 60,
  expandToParent: true,
  enableQueryRewrite: true
})

let mediaRecorder: MediaRecorder | null = null
let audioChunks: Blob[] = []

function renderMd(text: string): string {
  return marked.parse(text || '') as string
}

async function scrollToBottom() {
  await nextTick()
  if (msgBoxRef.value) {
    msgBoxRef.value.scrollTop = msgBoxRef.value.scrollHeight
  }
}

async function loadMeta() {
  try {
    const kw = sessionSearch.value.trim() ? `&keyword=${encodeURIComponent(sessionSearch.value.trim())}` : ''
    const [sess, tax, sk] = await Promise.all([
      apiRequest<any[]>(`/api/v1/chat/sessions?kbId=${appStore.kbId}&limit=30${kw}`),
      apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/taxonomy`),
      apiRequest<any[]>('/api/v1/skills?onlyEnabled=true').catch(() => [])
    ])
    sessions.value = sess || []
    folders.value = tax?.folders || []
    skills.value = sk || []
  } catch {}
}

function startNewSession() {
  currentSessionId.value = ''
  messages.value = []
  activeSource.value = null
}

async function selectSession(sid: string) {
  currentSessionId.value = sid
  const list = await apiRequest<any[]>(`/api/v1/chat/sessions/${sid}/messages`)
  messages.value = (list || []).map(m => ({
    id: m.id,
    question: m.question,
    answer: m.answer,
    citations: m.citations || [],
    feedback: m.feedback || 0,
    meta: `耗时 ${m.latencyMs} ms`
  }))
  activeSource.value = null
  scrollToBottom()
}

async function deleteSession(sid: string) {
  await apiRequest(`/api/v1/chat/sessions/${sid}`, { method: 'DELETE' })
  if (currentSessionId.value === sid) startNewSession()
  loadMeta()
}

async function forkFromMessage(msgId: string) {
  const res = await apiRequest<any>(`/api/v1/chat/sessions/${currentSessionId.value}/fork?fromMessageId=${msgId}`, { method: 'POST' })
  ElMessage.success(`已分支新会话 (${res.copiedTurns} 轮)`)
  await loadMeta()
  selectSession(res.newSessionId)
}

async function rewindToMessage(msgId: string) {
  const res = await apiRequest<any>(`/api/v1/chat/sessions/${currentSessionId.value}/rewind?toMessageId=${msgId}`, { method: 'POST' })
  ElMessage.success(`已回滚，清理后续 ${res.deletedTurns} 轮`)
  selectSession(currentSessionId.value)
}

async function compactCurrentSession() {
  const res = await apiRequest<any>(`/api/v1/chat/sessions/${currentSessionId.value}/compact`, { method: 'POST' })
  ElMessage.success(res.compacted ? `已压缩 ${res.compressedTurns} 轮历史为摘要` : res.message)
  if (res.compacted) selectSession(currentSessionId.value)
}

async function sendSteer() {
  if (!steerInput.value.trim() || !currentSessionId.value) return
  await apiRequest(`/api/v1/chat/sessions/${currentSessionId.value}/steer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ instruction: steerInput.value.trim() })
  })
  ElMessage.success('追加指令已注入，下一轮推理自动采纳')
  steerInput.value = ''
}

async function sendQuestion() {
  const q = question.value.trim()
  if (!q || streaming.value) return
  question.value = ''

  const history = messages.value.slice(-3).flatMap(m => [
    { role: 'user', content: m.question },
    { role: 'assistant', content: m.answer }
  ])
  const tags = tagsInput.value.split(/[,，]/).map(s => s.trim()).filter(Boolean)
  const payload: any = {
    kbId: appStore.kbId,
    sessionId: currentSessionId.value || null,
    question: q,
    folderPath: folderFilter.value || null,
    tags: tags.length ? tags : null,
    skillId: selectedSkillId.value || null,
    attachmentIds: tempAttachments.value.length ? tempAttachments.value.map(a => a.id) : null,
    history,
    retrievalOverride: { ...retrieval.value }
  }

  const turn: any = { question: q, answer: '', citations: [], traces: [], subAgents: [], rewritten: '', meta: '' }
  messages.value.push(turn)
  streaming.value = true
  scrollToBottom()

  try {
    if (mode.value === 'multi') {
      const data = await apiRequest<any>('/api/v1/chat/multi-agent/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      turn.answer = data.answer
      turn.citations = data.citations || []
      turn.subAgents = data.subAgents || []
      turn.meta = `多 Agent (${data.subtaskCount} 个子任务) · 耗时 ${data.latencyMs} ms`
    } else {
      const url = mode.value === 'agent' ? '/api/v1/chat/agent/stream' : '/api/v1/chat/stream'
      await streamSse(url, payload, (ev, data) => {
        if (ev === 'rewrite') turn.rewritten = data.rewrittenQuestion
        else if (ev === 'tool_call') turn.traces.push({ step: data.step, toolName: data.toolName, arguments: data.arguments })
        else if (ev === 'tool_result') {
          const item = turn.traces.find((t: any) => t.step === data.step)
          if (item) { item.durationMs = data.durationMs; item.resultSummary = data.resultSummary }
        } else if (ev === 'steer_applied') {
          turn.traces.push({ step: turn.traces.length + 1, toolName: 'steer_instruction', arguments: data.instruction, durationMs: 0 })
        } else if (ev === 'citations') {
          turn.citations = data || []
          if (turn.citations.length && !activeSource.value) inspectCitation(turn.citations[0])
        } else if (ev === 'delta') {
          turn.answer += data.content || ''
          scrollToBottom()
        } else if (ev === 'done') {
          if (data.sessionId) currentSessionId.value = data.sessionId
          turn.meta = mode.value === 'agent'
            ? `Agent ${data.iterations || 1} 轮推理 · 耗时 ${data.latencyMs} ms`
            : `耗时 ${data.latencyMs} ms${data.totalTokens ? ' · ' + data.totalTokens + ' tokens' : ''}`
        } else if (ev === 'error') {
          turn.answer += `\n\n> 错误：${data.message}`
        }
      })
    }
    loadMeta()
  } catch (e: any) {
    turn.answer = `请求失败：${e.message}`
  } finally {
    streaming.value = false
    scrollToBottom()
  }
}

async function inspectCitation(c: any) {
  sourceViewMode.value = 'text'
  if (c.fileName === 'FAQ') {
    activeSource.value = { docTitle: 'FAQ 标准问答库', chapterPath: c.chapterPath, content: c.snippet }
    return
  }
  try {
    activeSource.value = await apiRequest(`/api/v1/chat/citations/${c.chunkId}/context`)
  } catch {
    activeSource.value = { docTitle: c.docTitle, chapterPath: c.chapterPath, pageNumber: c.pageNumber, content: c.snippet }
  }
}

async function onSourceModeChange(val: string | number | boolean | undefined) {
  if (val !== 'pdf' || !activeSource.value?.previewUrl) return
  if (pdfLoadedDocId.value === activeSource.value.docId && pdfBlobUrl.value) return
  pdfLoading.value = true
  try {
    const resp = await fetch(activeSource.value.previewUrl, { headers: buildHeaders() })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const blob = await resp.blob()
    if (pdfBlobUrl.value) URL.revokeObjectURL(pdfBlobUrl.value)
    pdfBlobUrl.value = URL.createObjectURL(blob)
    pdfLoadedDocId.value = activeSource.value.docId
  } catch (e: any) {
    ElMessage.error('加载 PDF 原件失败: ' + e.message)
    sourceViewMode.value = 'text'
  } finally {
    pdfLoading.value = false
  }
}

async function submitFeedback(m: any, rating: number) {
  const nextRating = m.feedback === rating ? 0 : rating
  await apiRequest('/api/v1/chat/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messageId: m.id || null,
      sessionId: currentSessionId.value || null,
      question: m.question,
      rating: nextRating
    })
  })
  m.feedback = nextRating
  ElMessage.success(nextRating > 0 ? '已记录点赞反馈' : (nextRating < 0 ? '已记录点踩反馈，后续将用于复盘优化' : '已取消反馈'))
}

async function onUploadAttachment(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const fd = new FormData()
  fd.append('file', file)
  const resp = await fetch('/api/v1/chat/attachments', { method: 'POST', headers: buildHeaders(), body: fd })
  const json = await resp.json()
  if (json.code === 200) {
    tempAttachments.value.push({ id: json.data.attachmentId, fileName: json.data.fileName })
    ElMessage.success(`临时附件已解析 (${json.data.charCount} 字)`)
  } else {
    ElMessage.error(json.message || '附件解析失败')
  }
  input.value = ''
}

async function toggleVoice() {
  if (recording.value && mediaRecorder) {
    mediaRecorder.stop()
    recording.value = false
    return
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    audioChunks = []
    mediaRecorder = new MediaRecorder(stream)
    mediaRecorder.ondataavailable = ev => audioChunks.push(ev.data)
    mediaRecorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop())
      const fd = new FormData()
      fd.append('file', new Blob(audioChunks, { type: 'audio/webm' }), 'voice.webm')
      const resp = await fetch('/api/v1/chat/asr/transcribe', { method: 'POST', headers: buildHeaders(), body: fd })
      const json = await resp.json()
      if (json.code === 200) {
        question.value = (question.value ? question.value + ' ' : '') + (json.data.text || '')
      } else {
        ElMessage.error(json.message || '语音识别失败')
      }
    }
    mediaRecorder.start()
    recording.value = true
  } catch (e: any) {
    ElMessage.error('无法访问麦克风: ' + e.message)
  }
}

function exportMarkdown() {
  if (!messages.value.length) return
  const md = messages.value.map((m, i) => `## Q${i + 1}: ${m.question}\n\n${m.answer}\n`).join('\n---\n\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }))
  a.download = `rag-session-${Date.now()}.md`
  a.click()
}

watch(() => appStore.kbId, loadMeta)
onMounted(loadMeta)
</script>

<style scoped>
.chat-layout {
  display: grid;
  grid-template-columns: 230px 1fr 330px;
  gap: 14px;
  height: calc(100vh - 94px);
}
.session-pane, .chat-main, .source-pane {
  background: #fff;
  border: 1px solid var(--wk-border);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.pane-head {
  padding: 12px 14px;
  border-bottom: 1px solid var(--wk-border);
}
.session-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}
.session-item {
  padding: 9px 10px;
  border-radius: 8px;
  cursor: pointer;
  margin-bottom: 4px;
}
.session-item:hover { background: #f8fafc; }
.session-item.active { background: #eff6ff; border: 1px solid #bfdbfe; }
.session-title { font-size: 13px; font-weight: 500; color: #1e293b; }
.session-meta { display: flex; justify-content: space-between; font-size: 11px; color: var(--wk-muted); margin-top: 4px; }
.session-actions { padding: 10px; border-top: 1px solid var(--wk-border); display: flex; gap: 8px; justify-content: center; }

.chat-toolbar {
  padding: 10px 14px;
  border-bottom: 1px solid var(--wk-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.toolbar-filters { display: flex; gap: 8px; align-items: center; }
.msg-list { flex: 1; overflow-y: auto; padding: 16px; }
.welcome-box { text-align: center; padding: 60px 20px; color: var(--wk-muted); }
.turn-block { margin-bottom: 20px; }
.user-bubble {
  background: #eff6ff;
  border: 1px solid #dbeafe;
  padding: 10px 14px;
  border-radius: 10px;
  margin-bottom: 10px;
}
.bubble-text { font-size: 14px; font-weight: 500; color: #1e3a8a; white-space: pre-wrap; }
.bubble-ops { margin-top: 4px; display: flex; gap: 8px; }
.bot-bubble {
  background: #fafafa;
  border: 1px solid var(--wk-border);
  padding: 14px;
  border-radius: 10px;
}
.rewrite-chip { font-size: 12px; color: #1d4ed8; background: #eff6ff; padding: 4px 10px; border-radius: 6px; margin-bottom: 8px; }
.trace-collapse { margin-bottom: 10px; }
.trace-row { font-size: 12px; padding: 6px 0; border-bottom: 1px dashed #e2e8f0; }
.trace-ms { color: var(--wk-muted); margin-left: 6px; }
.trace-sub { color: #475569; margin-top: 2px; word-break: break-all; }
.bot-footer { margin-top: 10px; padding-top: 8px; border-top: 1px solid #f1f5f9; }
.meta-text { font-size: 11px; color: var(--wk-muted); display: block; margin-bottom: 6px; }
.cit-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cit-tag { cursor: pointer; }

.steer-bar { padding: 8px 14px; background: #fffbeb; border-top: 1px solid #fde68a; display: flex; gap: 8px; }
.composer { padding: 10px 14px; border-top: 1px solid var(--wk-border); }
.composer-tools { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; flex-wrap: wrap; }
.composer-row { display: flex; gap: 10px; align-items: flex-end; }

.source-body { flex: 1; overflow-y: auto; padding: 14px; font-size: 13px; line-height: 1.65; }
.source-title { font-weight: 700; font-size: 14px; color: #0f172a; }
.source-path { font-size: 12px; color: var(--wk-gold); margin: 4px 0 12px; }
.ctx-block { padding: 10px; border-radius: 8px; margin-bottom: 10px; white-space: pre-wrap; background: #f8fafc; }
.ctx-block.highlight { background: #fef9c3; border: 1px solid #facc15; }
.ctx-block.muted { color: #64748b; font-size: 12px; }
.ctx-label { font-size: 11px; font-weight: 700; margin-bottom: 4px; color: #334155; }
</style>
