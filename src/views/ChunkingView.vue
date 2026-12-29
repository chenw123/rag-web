<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">语义切块调优与修订历史</h2>
        <p class="page-subtitle">实时预览章节路径与父子块效果，支持单文档/全库重切与分块历史版本回滚</p>
      </div>
    </div>

    <el-row :gutter="16">
      <el-col :span="8">
        <el-card shadow="never">
          <el-form label-position="top" size="small">
            <el-form-item label="目标文档">
              <el-select v-model="docId" style="width:100%" placeholder="选择文档">
                <el-option v-for="d in docs" :key="d.id" :label="`${d.title} (${d.status})`" :value="d.id" />
              </el-select>
            </el-form-item>
            <el-form-item label="子块/标准块大小 (chunkSize)"><el-input-number v-model="cfg.chunkSize" :min="100" :max="8000" style="width:100%" /></el-form-item>
            <el-form-item label="重叠字符数 (chunkOverlap)"><el-input-number v-model="cfg.chunkOverlap" :min="0" :max="2000" style="width:100%" /></el-form-item>
            <el-form-item label="最小切块阈值"><el-input-number v-model="cfg.minChunkSize" :min="0" :max="500" style="width:100%" /></el-form-item>
            <el-checkbox v-model="cfg.enableParentChild">开启父子切块（小块精准召回 + 大块完整语义）</el-checkbox>
            <el-form-item v-if="cfg.enableParentChild" label="父块目标大小" style="margin-top:8px">
              <el-input-number v-model="cfg.parentChunkSize" :min="200" :max="12000" style="width:100%" />
            </el-form-item>
            <el-checkbox v-model="cfg.headingSplitEnabled">按标题层级切分并追踪章节路径</el-checkbox><br />
            <el-checkbox v-model="cfg.preserveTables">保护 Markdown 表格不被截断</el-checkbox><br />
            <el-checkbox v-model="cfg.preserveCodeBlocks">保护代码块不被截断</el-checkbox><br />
            <el-checkbox v-model="cfg.enableDoc2Query">开启 Doc2Query 假设问题增强</el-checkbox>
          </el-form>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
            <el-button type="primary" @click="preview">实时预览</el-button>
            <el-button @click="rechunkSingle">重切当前文档</el-button>
            <el-button @click="loadSaved">查看已入库分块</el-button>
          </div>
          <el-button type="danger" plain style="width:100%;margin-top:12px" @click="rechunkAll">应用参数并重切整个知识库</el-button>
        </el-card>
      </el-col>

      <el-col :span="16">
        <el-card shadow="never">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>{{ listTitle }}</strong>
              <span style="font-size:12px;color:#64748b">{{ summary }}</span>
            </div>
          </template>
          <div v-for="c in chunks" :key="c.id" class="chunk-item" :style="{ opacity: editable && !c.enabled ? 0.5 : 1 }">
            <div class="chunk-head">
              <div>
                <el-tag size="small" :type="c.chunkType === 'PARENT' ? 'primary' : (c.chunkType === 'CHILD' ? 'warning' : 'info')">{{ c.chunkType }}</el-tag>
                <strong style="margin-left:6px">#{{ c.chunkIndex }}</strong>
                <span style="margin-left:8px;color:#475569">章节：{{ c.chapterPath || '正文' }}</span>
                <span v-if="c.pageNumber" style="color:#64748b"> · 第 {{ c.pageNumber }} 页</span>
                <span style="color:#94a3b8"> · {{ c.charCount }} 字</span>
              </div>
              <div v-if="editable">
                <el-button link size="small" @click="editChunk(c)">编辑</el-button>
                <el-button link size="small" @click="openRevisions(c.id)">历史/回滚</el-button>
                <el-button link size="small" @click="toggleChunk(c)">{{ c.enabled ? '禁用' : '启用' }}</el-button>
              </div>
            </div>
            <pre class="chunk-body">{{ c.content }}</pre>
          </div>
          <el-empty v-if="!chunks.length" description="请选择文档后点击「实时预览」或「查看已入库分块」" />
        </el-card>
      </el-col>
    </el-row>

    <el-drawer v-model="revVisible" title="分块修订历史与回滚" size="460px">
      <div v-for="r in revisions" :key="r.id" class="chunk-item">
        <div class="chunk-head">
          <strong>版本 v{{ r.version }}</strong>
          <el-button size="small" type="primary" @click="rollback(r.chunkId, r.id)">回滚到此版本前</el-button>
        </div>
        <pre class="chunk-body">{{ r.oldContent }}</pre>
      </div>
      <el-empty v-if="!revisions.length" description="暂无修订历史" />
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

const route = useRoute()
const docs = ref<any[]>([])
const docId = ref('')
const chunks = ref<any[]>([])
const listTitle = ref('分块列表')
const summary = ref('')
const editable = ref(false)
const revVisible = ref(false)
const revisions = ref<any[]>([])

const cfg = ref({
  chunkSize: 500,
  chunkOverlap: 80,
  minChunkSize: 60,
  enableParentChild: true,
  parentChunkSize: 1400,
  headingSplitEnabled: true,
  preserveTables: true,
  preserveCodeBlocks: true,
  enableDoc2Query: false
})

async function loadDocs() {
  const data = await apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/documents?page=1&size=100`)
  docs.value = data.items || []
  const qId = String(route.query.docId || '')
  if (qId && docs.value.some(d => d.id === qId)) docId.value = qId
  else if (docs.value.length && !docId.value) docId.value = docs.value[0].id
}

async function preview() {
  if (!docId.value) return
  const data = await apiRequest<any>(`/api/v1/admin/documents/${docId.value}/chunks/preview`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg.value)
  })
  editable.value = false
  listTitle.value = '实时切块预览（未落库）'
  summary.value = `共 ${data.total} 块（父块 ${data.parentCount} / 检索块 ${data.searchableCount}）`
  chunks.value = data.chunks || []
}

async function loadSaved() {
  if (!docId.value) return
  editable.value = true
  listTitle.value = '已入库分块'
  chunks.value = await apiRequest<any[]>(`/api/v1/admin/documents/${docId.value}/chunks`)
  summary.value = `共 ${chunks.value.length} 块`
}

async function rechunkSingle() {
  if (!docId.value) return
  await apiRequest(`/api/v1/admin/documents/${docId.value}/rechunk`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chunkingConfig: cfg.value })
  })
  ElMessage.success('已提交单文档重切任务')
}

async function rechunkAll() {
  await ElMessageBox.confirm('确认按当前参数重切整个知识库的全部文档？', '批量重切', { type: 'warning' })
  const res = await apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/rechunk-all`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chunkingConfig: cfg.value })
  })
  ElMessage.success(`已提交全库重切，共 ${res.scheduledCount} 份文档`)
}

async function editChunk(c: any) {
  const { value } = await ElMessageBox.prompt('编辑分块内容（自动留痕并刷新向量）', '编辑分块', { inputType: 'textarea', inputValue: c.content })
  await apiRequest(`/api/v1/admin/chunks/${c.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: value })
  })
  ElMessage.success('已保存')
  loadSaved()
}

async function toggleChunk(c: any) {
  await apiRequest(`/api/v1/admin/chunks/${c.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !c.enabled })
  })
  loadSaved()
}

async function openRevisions(chunkId: string) {
  revisions.value = await apiRequest<any[]>(`/api/v1/admin/chunks/${chunkId}/revisions`)
  revVisible.value = true
}

async function rollback(chunkId: string, revId: string) {
  await apiRequest(`/api/v1/admin/chunks/${chunkId}/rollback/${revId}`, { method: 'POST' })
  revVisible.value = false
  ElMessage.success('已回滚并刷新向量')
  loadSaved()
}

watch(() => appStore.kbId, loadDocs)
onMounted(loadDocs)
</script>

<style scoped>
.chunk-item { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; background: #fcfcfd; }
.chunk-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 12px; }
.chunk-body { margin: 0; white-space: pre-wrap; font-size: 12.5px; line-height: 1.6; max-height: 200px; overflow-y: auto; background: #fff; padding: 8px; border-radius: 6px; border: 1px solid #f1f5f9; font-family: inherit; }
</style>
