<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">知识库与文档管理</h2>
        <p class="page-subtitle">支持 Word/PDF/Excel/PPT/Markdown/图片 AI OCR 批量上传、网页抓取与目录/标签管理</p>
      </div>
      <div style="display:flex;gap:8px">
        <el-button @click="createKbVisible = true">+ 新建知识库</el-button>
        <el-button @click="retryFailed">重试失败文档</el-button>
        <el-button type="primary" @click="loadAll">刷新</el-button>
      </div>
    </div>

    <el-row :gutter="12" style="margin-bottom:14px">
      <el-col :span="4" v-for="c in statCards" :key="c.label">
        <el-card shadow="never" body-style="padding:12px 16px">
          <div style="font-size:12px;color:#64748b">{{ c.label }}</div>
          <div style="font-size:22px;font-weight:700;margin-top:4px" :style="{ color: c.color }">{{ c.value }}</div>
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="never" style="margin-bottom:14px">
      <div
        class="drop-zone"
        :class="{ dragging: isDragging }"
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="onDropFiles"
        @click="fileRef?.click()"
      >
        <div style="font-size:14px;font-weight:600;color:#1e293b">拖拽文件到此处，或点击选择多份文档批量上传</div>
        <div style="font-size:12px;color:#64748b;margin-top:4px">支持 PDF（含扫描件 AI OCR）、Word、Excel、PPT、Markdown、TXT、CSV、PNG/JPG 图片</div>
        <div v-if="pendingFiles.length" style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;justify-content:center" @click.stop>
          <el-tag v-for="(f, i) in pendingFiles" :key="i" size="small" closable @close="pendingFiles.splice(i, 1)">
            {{ f.name }}
          </el-tag>
        </div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:10px 0">
        <input ref="fileRef" type="file" multiple style="display:none" accept=".md,.markdown,.txt,.csv,.docx,.pdf,.xlsx,.pptx,.png,.jpg,.jpeg,.webp" @change="onPickFiles" />
        <el-input v-model="uploadFolder" placeholder="目录路径 如 /运维/数据库" style="width:180px" size="small" />
        <el-input v-model="uploadTags" placeholder="标签(逗号分隔)" style="width:180px" size="small" />
        <el-button type="primary" size="small" :loading="uploading" @click="batchUpload">
          批量上传入库{{ pendingFiles.length ? ` (${pendingFiles.length} 份)` : '' }}
        </el-button>
      </div>
      <div style="display:flex;gap:10px;align-items:center;padding-top:10px;border-top:1px dashed #e5e7eb">
        <el-input v-model="webUrl" size="small" placeholder="粘贴公开网页 URL 自动抓取转 Markdown 入库..." style="flex:1" />
        <el-button size="small" @click="importUrl">抓取网页入库</el-button>
      </div>
    </el-card>

    <el-card shadow="never">
      <div style="display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap">
        <el-select v-model="filterFolder" size="small" clearable placeholder="全部目录" style="width:160px" @change="loadDocs">
          <el-option v-for="f in folders" :key="f.folder" :label="`${f.folder} (${f.doc_count})`" :value="f.folder" />
        </el-select>
        <el-select v-model="filterTag" size="small" clearable placeholder="全部标签" style="width:150px" @change="loadDocs">
          <el-option v-for="t in tags" :key="t.tag" :label="`${t.tag} (${t.doc_count})`" :value="t.tag" />
        </el-select>
        <el-input v-model="filterKw" size="small" placeholder="搜索文档名..." style="width:200px" clearable @keyup.enter="loadDocs" />
        <el-button size="small" @click="loadDocs">筛选</el-button>
      </div>

      <el-table :data="docs" stripe size="small">
        <el-table-column label="文档名称" min-width="240">
          <template #default="{ row }">
            <div style="font-weight:600">{{ row.title }}</div>
            <div style="font-size:11px;color:#64748b">{{ row.fileName }} · {{ row.parserType }}</div>
          </template>
        </el-table-column>
        <el-table-column label="目录 / 标签" min-width="170">
          <template #default="{ row }">
            <div>📁 {{ row.folderPath || '/' }}</div>
            <div style="margin-top:3px">
              <el-tag v-for="t in (row.tags || [])" :key="t" size="small" style="margin-right:4px">{{ t }}</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态与进度" width="180">
          <template #default="{ row }">
            <el-tag :type="row.status === 'READY' ? 'success' : (row.status === 'FAILED' ? 'danger' : 'warning')" size="small">
              {{ row.status }}
            </el-tag>
            <div v-if="row.status !== 'READY' && row.status !== 'FAILED'" style="margin-top:4px">
              <el-progress :percentage="row.progress || 0" :stroke-width="6" />
              <div style="font-size:11px;color:#64748b">{{ row.progressMessage }}</div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="检索块/父块" width="110">
          <template #default="{ row }">{{ row.chunkCount }} / {{ row.parentCount }}</template>
        </el-table-column>
        <el-table-column prop="errorMessage" label="错误信息" min-width="180" show-overflow-tooltip />
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button link size="small" @click="editMeta(row)">目录/标签</el-button>
            <el-button link size="small" type="primary" @click="$router.push({ path: '/chunking', query: { docId: row.id } })">切块调优</el-button>
            <el-button link size="small" type="danger" @click="deleteDoc(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog v-model="createKbVisible" title="新建知识库" width="420px">
      <el-form label-position="top">
        <el-form-item label="知识库名称"><el-input v-model="newKb.name" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="newKb.description" type="textarea" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createKbVisible = false">取消</el-button>
        <el-button type="primary" @click="createKb">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest, buildHeaders } from '@/api/client'

const stats = ref<any>({})
const docs = ref<any[]>([])
const folders = ref<any[]>([])
const tags = ref<any[]>([])
const filterFolder = ref('')
const filterTag = ref('')
const filterKw = ref('')
const uploadFolder = ref('/')
const uploadTags = ref('')
const webUrl = ref('')
const uploading = ref(false)
const isDragging = ref(false)
const pendingFiles = ref<File[]>([])
const fileRef = ref<HTMLInputElement | null>(null)
const createKbVisible = ref(false)
const newKb = ref({ name: '', description: '' })

const statCards = computed(() => [
  { label: '文档总数', value: stats.value.total_docs ?? 0, color: '#0f172a' },
  { label: '已就绪 (READY)', value: stats.value.ready_docs ?? 0, color: '#059669' },
  { label: '处理中', value: stats.value.processing_docs ?? 0, color: '#d97706' },
  { label: '失败 (FAILED)', value: stats.value.failed_docs ?? 0, color: '#dc2626' },
  { label: '检索分块', value: stats.value.total_chunks ?? 0, color: '#2563eb' },
  { label: '父块数', value: stats.value.total_parents ?? 0, color: '#7c3aed' }
])

async function loadDocs() {
  const qs = new URLSearchParams({ page: '1', size: '100' })
  if (filterFolder.value) qs.set('folderPath', filterFolder.value)
  if (filterTag.value) qs.set('tag', filterTag.value)
  if (filterKw.value) qs.set('keyword', filterKw.value)
  const data = await apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/documents?${qs.toString()}`)
  docs.value = data.items || []
}

async function loadAll() {
  const [st, tax] = await Promise.all([
    apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/stats`),
    apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/taxonomy`)
  ])
  stats.value = st || {}
  folders.value = tax?.folders || []
  tags.value = tax?.tags || []
  await loadDocs()
}

function onPickFiles(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files && input.files.length) {
    pendingFiles.value.push(...Array.from(input.files))
    input.value = ''
  }
}

function onDropFiles(e: DragEvent) {
  isDragging.value = false
  const files = e.dataTransfer?.files
  if (files && files.length) {
    pendingFiles.value.push(...Array.from(files))
  }
}

async function batchUpload() {
  if (!pendingFiles.value.length) return ElMessage.warning('请先拖拽或选择要上传的文件')
  uploading.value = true
  try {
    const fd = new FormData()
    for (const f of pendingFiles.value) fd.append('files', f)
    if (uploadFolder.value) fd.append('folderPath', uploadFolder.value)
    if (uploadTags.value) fd.append('tags', uploadTags.value)
    const resp = await fetch(`/api/v1/admin/kbs/${appStore.kbId}/documents/batch`, { method: 'POST', headers: buildHeaders(), body: fd })
    const json = await resp.json()
    if (json.code !== 200) throw new Error(json.message)
    ElMessage.success(`已受理 ${json.data.acceptedCount} 份，跳过 ${json.data.rejectedCount} 份`)
    pendingFiles.value = []
    if (fileRef.value) fileRef.value.value = ''
    loadAll()
  } catch (e: any) {
    ElMessage.error(e.message)
  } finally {
    uploading.value = false
  }
}

async function importUrl() {
  if (!webUrl.value.trim()) return
  const tagsArr = uploadTags.value.split(/[,，]/).map(s => s.trim()).filter(Boolean)
  await apiRequest(`/api/v1/admin/kbs/${appStore.kbId}/documents/url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: webUrl.value.trim(), folderPath: uploadFolder.value || '/', tags: tagsArr })
  })
  webUrl.value = ''
  ElMessage.success('网页已抓取并提交入库')
  loadAll()
}

async function retryFailed() {
  const res = await apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/retry-failed`, { method: 'POST' })
  ElMessage.success(`已重试 ${res.retriedCount} 份失败文档`)
  loadAll()
}

async function editMeta(row: any) {
  const { value: folder } = await ElMessageBox.prompt('目录路径（如 /运维/数据库）', '编辑目录', { inputValue: row.folderPath || '/' })
  const { value: tStr } = await ElMessageBox.prompt('标签（逗号分隔）', '编辑标签', { inputValue: (row.tags || []).join(',') })
  await apiRequest(`/api/v1/admin/documents/${row.id}/meta`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderPath: folder, tags: (tStr || '').split(/[,，]/).map((s: string) => s.trim()).filter(Boolean) })
  })
  ElMessage.success('已更新')
  loadAll()
}

async function deleteDoc(id: string) {
  await ElMessageBox.confirm('确认删除该文档及所有关联向量？', '删除确认', { type: 'warning' })
  await apiRequest(`/api/v1/admin/documents/${id}`, { method: 'DELETE' })
  ElMessage.success('已删除')
  loadAll()
}

async function createKb() {
  if (!newKb.value.name.trim()) return
  const kb = await apiRequest<any>('/api/v1/admin/kbs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newKb.value)
  })
  createKbVisible.value = false
  newKb.value = { name: '', description: '' }
  appStore.kbs.unshift(kb)
  appStore.setKbId(kb.id)
  ElMessage.success('知识库创建成功')
}

watch(() => appStore.kbId, loadAll)
onMounted(loadAll)
</script>

<style scoped>
.drop-zone {
  border: 2px dashed #cbd5e1;
  border-radius: 10px;
  padding: 18px 14px;
  text-align: center;
  cursor: pointer;
  background: #f8fafc;
  transition: all 0.2s ease;
}
.drop-zone:hover,
.drop-zone.dragging {
  border-color: #2563eb;
  background: #eff6ff;
}
</style>
