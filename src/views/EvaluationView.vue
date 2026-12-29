<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">RAG 自动化评测体系</h2>
        <p class="page-subtitle">导入标准 QA 评测集，批量运行并发检索与问答评测，量化输出 Recall@K、MRR、NDCG 与大模型忠实度/相关性打分</p>
      </div>
      <div style="display:flex;gap:8px">
        <el-button type="primary" @click="openNewDataset">+ 新建评测集</el-button>
        <el-button @click="loadAll">刷新</el-button>
      </div>
    </div>

    <el-row :gutter="14">
      <!-- 左侧：评测集管理 -->
      <el-col :span="10">
        <el-card shadow="never">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>QA 评测集列表</strong>
              <span style="font-size:12px;color:#64748b">当前知识库：{{ appStore.kbId }}</span>
            </div>
          </template>
          <el-table :data="datasets" stripe size="small">
            <el-table-column prop="name" label="评测集名称" min-width="140" />
            <el-table-column prop="caseCount" label="用例数" width="75" />
            <el-table-column label="操作" width="210" fixed="right">
              <template #default="{ row }">
                <el-button link size="small" type="success" @click="openRunDialog(row)">运行评测</el-button>
                <el-button link size="small" type="primary" @click="editDataset(row)">编辑</el-button>
                <el-button link size="small" type="danger" @click="deleteDataset(row.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!datasets.length" description="暂无评测集，点击右上角新建" :image-size="60" />
        </el-card>
      </el-col>

      <!-- 右侧：评测运行历史与指标对比 -->
      <el-col :span="14">
        <el-card shadow="never">
          <template #header>
            <strong>评测运行记录与指标对比</strong>
          </template>
          <el-table :data="runs" stripe size="small">
            <el-table-column prop="datasetName" label="评测集" min-width="130" />
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag :type="row.status === 'COMPLETED' ? 'success' : (row.status === 'FAILED' ? 'danger' : 'warning')" size="small">
                  {{ row.status }} ({{ row.completedCases }}/{{ row.totalCases }})
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="Recall@K" width="88">
              <template #default="{ row }">{{ pct(row.metrics?.recallAtK) }}</template>
            </el-table-column>
            <el-table-column label="MRR" width="76">
              <template #default="{ row }">{{ fmt4(row.metrics?.mrr) }}</template>
            </el-table-column>
            <el-table-column label="NDCG" width="76">
              <template #default="{ row }">{{ fmt4(row.metrics?.ndcgAtK) }}</template>
            </el-table-column>
            <el-table-column label="忠实/相关" width="95">
              <template #default="{ row }">
                <span v-if="row.metrics?.avgFaithfulness !== undefined">
                  {{ row.metrics.avgFaithfulness }} / {{ row.metrics.avgRelevance }}
                </span>
                <span v-else style="color:#94a3b8">-</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button link size="small" type="primary" @click="viewRunDetail(row.id)">详情</el-button>
                <el-button link size="small" type="danger" @click="deleteRun(row.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>

    <!-- 评测详情面板 -->
    <el-card v-if="activeRun" shadow="never" style="margin-top:14px">
      <template #header>
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>评测报告详情：{{ activeRun.datasetName }}（TopK={{ activeRun.topK }}）</strong>
          <el-button size="small" @click="activeRun = null">关闭</el-button>
        </div>
      </template>

      <el-row :gutter="12" style="margin-bottom:14px">
        <el-col :span="4" v-for="card in detailCards" :key="card.label">
          <div style="padding:10px 14px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc">
            <div style="font-size:12px;color:#64748b">{{ card.label }}</div>
            <div style="font-size:20px;font-weight:700;margin-top:4px" :style="{ color: card.color }">{{ card.value }}</div>
          </div>
        </el-col>
      </el-row>

      <el-table :data="activeRun.results || []" stripe size="small">
        <el-table-column prop="index" label="#" width="46" />
        <el-table-column prop="question" label="测试问题" min-width="180" />
        <el-table-column label="召回/MRR/NDCG" width="145">
          <template #default="{ row }">
            <div>R: {{ pct(row.recallAtK) }} · MRR: {{ fmt4(row.mrr) }}</div>
            <div style="font-size:11px;color:#64748b">NDCG: {{ fmt4(row.ndcgAtK) }} · {{ row.latencyMs }}ms</div>
          </template>
        </el-table-column>
        <el-table-column label="命中章节 Top3" min-width="180">
          <template #default="{ row }">
            <div v-for="(ch, i) in (row.topChapters || [])" :key="i" style="font-size:11px;color:#334155">{{ i + 1 }}. {{ ch }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="actualAnswer" label="模型实际回答" min-width="220" show-overflow-tooltip />
        <el-table-column label="LLM 裁判打分" width="160">
          <template #default="{ row }">
            <div v-if="row.faithfulness !== null && row.faithfulness !== undefined">
              <el-tag size="small" type="success">忠实 {{ row.faithfulness }}</el-tag>
              <el-tag size="small" type="primary" style="margin-left:4px">相关 {{ row.relevance }}</el-tag>
              <div style="font-size:11px;color:#64748b;margin-top:3px">{{ row.judgeReason }}</div>
            </div>
            <span v-else style="color:#94a3b8">未开启裁判</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <!-- 新建/编辑评测集弹窗 -->
    <el-dialog v-model="dsDialogVisible" :title="dsForm.id ? '编辑 QA 评测集' : '新建 QA 评测集'" width="760px">
      <el-form label-position="top" size="small">
        <el-row :gutter="12">
          <el-col :span="12"><el-form-item label="评测集名称"><el-input v-model="dsForm.name" placeholder="如：核心业务规范 20 题评测集" /></el-form-item></el-col>
          <el-col :span="12"><el-form-item label="说明"><el-input v-model="dsForm.description" placeholder="用于对比切块与检索参数效果" /></el-form-item></el-col>
        </el-row>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <strong>评测用例列表（{{ dsForm.cases.length }} 条）</strong>
          <el-button size="small" type="primary" plain @click="addCaseRow">+ 新增用例</el-button>
        </div>
        <div style="max-height:320px;overflow-y:auto;padding-right:4px">
          <div v-for="(c, i) in dsForm.cases" :key="i" style="border:1px solid #e2e8f0;border-radius:8px;padding:10px;margin-bottom:8px;background:#f8fafc">
            <div style="display:flex;justify-content:space-between;margin-bottom:6px">
              <span style="font-size:12px;font-weight:600">用例 #{{ i + 1 }}</span>
              <el-button link size="small" type="danger" @click="dsForm.cases.splice(i, 1)">删除</el-button>
            </div>
            <el-input v-model="c.question" placeholder="测试问题（必填）" style="margin-bottom:6px" />
            <el-row :gutter="8">
              <el-col :span="12"><el-input v-model="c.expectedKeywordsText" placeholder="期望命中关键词（逗号分隔，用于计算 Recall/MRR）" /></el-col>
              <el-col :span="12"><el-input v-model="c.expectedChapter" placeholder="期望命中章节名（可选）" /></el-col>
            </el-row>
            <el-input v-model="c.expectedAnswer" type="textarea" :rows="2" placeholder="参考标准答案（可选，供 LLM-as-a-Judge 对比打分）" style="margin-top:6px" />
          </div>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="dsDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveDataset">保存评测集</el-button>
      </template>
    </el-dialog>

    <!-- 运行评测参数弹窗 -->
    <el-dialog v-model="runDialogVisible" title="启动批量评测" width="420px">
      <el-form label-position="top" size="small">
        <el-form-item label="评测集">{{ runForm.datasetName }}</el-form-item>
        <el-form-item label="检索 Top K"><el-input-number v-model="runForm.topK" :min="1" :max="20" /></el-form-item>
        <el-form-item>
          <el-checkbox v-model="runForm.enableLlmJudge">开启 LLM-as-a-Judge 自动打分（忠实度 + 相关性，会消耗对话模型 Token）</el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="runDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="startRun">立即运行</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { ElMessage } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

const datasets = ref<any[]>([])
const runs = ref<any[]>([])
const activeRun = ref<any>(null)

const dsDialogVisible = ref(false)
const dsForm = ref<any>({ id: '', name: '', description: '', cases: [] })

const runDialogVisible = ref(false)
const runForm = ref({ datasetId: '', datasetName: '', topK: 5, enableLlmJudge: true })

let pollTimer: number | null = null

const pct = (v: any) => v === undefined || v === null ? '-' : `${(Number(v) * 100).toFixed(1)}%`
const fmt4 = (v: any) => v === undefined || v === null ? '-' : Number(v).toFixed(3)

const detailCards = computed(() => {
  const m = activeRun.value?.metrics || {}
  return [
    { label: 'Hit Rate 命中率', value: pct(m.hitRate), color: '#2563eb' },
    { label: 'Recall@K 召回率', value: pct(m.recallAtK), color: '#059669' },
    { label: 'MRR 排序均值', value: fmt4(m.mrr), color: '#7c3aed' },
    { label: 'NDCG@K', value: fmt4(m.ndcgAtK), color: '#0891b2' },
    { label: '忠实度 (0-10)', value: m.avgFaithfulness ?? '-', color: '#d97706' },
    { label: '相关性 (0-10)', value: m.avgRelevance ?? '-', color: '#dc2626' }
  ]
})

async function loadAll() {
  const [ds, r] = await Promise.all([
    apiRequest<any[]>(`/api/v1/admin/evaluation/datasets?kbId=${appStore.kbId}`),
    apiRequest<any[]>(`/api/v1/admin/evaluation/runs?kbId=${appStore.kbId}`)
  ])
  datasets.value = ds || []
  runs.value = r || []
  const hasRunning = runs.value.some(x => x.status === 'RUNNING')
  if (hasRunning && !pollTimer) {
    pollTimer = window.setInterval(loadAll, 3000)
  } else if (!hasRunning && pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function openNewDataset() {
  dsForm.value = {
    id: '',
    name: '',
    description: '',
    cases: [{ question: '', expectedKeywordsText: '', expectedChapter: '', expectedAnswer: '' }]
  }
  dsDialogVisible.value = true
}

function editDataset(row: any) {
  dsForm.value = {
    id: row.id,
    name: row.name,
    description: row.description || '',
    cases: (row.cases || []).map((c: any) => ({
      question: c.question || '',
      expectedKeywordsText: Array.isArray(c.expectedKeywords) ? c.expectedKeywords.join(', ') : (c.expectedKeywords || ''),
      expectedChapter: c.expectedChapter || '',
      expectedAnswer: c.expectedAnswer || ''
    }))
  }
  dsDialogVisible.value = true
}

function addCaseRow() {
  dsForm.value.cases.push({ question: '', expectedKeywordsText: '', expectedChapter: '', expectedAnswer: '' })
}

async function saveDataset() {
  const cases = dsForm.value.cases
    .filter((c: any) => c.question && c.question.trim())
    .map((c: any) => ({
      question: c.question.trim(),
      expectedKeywords: (c.expectedKeywordsText || '').split(/[,，]/).map((s: string) => s.trim()).filter(Boolean),
      expectedChapter: c.expectedChapter || '',
      expectedAnswer: c.expectedAnswer || ''
    }))
  await apiRequest('/api/v1/admin/evaluation/datasets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kbId: appStore.kbId,
      id: dsForm.value.id || undefined,
      name: dsForm.value.name,
      description: dsForm.value.description,
      cases
    })
  })
  dsDialogVisible.value = false
  ElMessage.success('评测集已保存')
  loadAll()
}

async function deleteDataset(id: string) {
  await apiRequest(`/api/v1/admin/evaluation/datasets/${id}`, { method: 'DELETE' })
  ElMessage.success('已删除评测集')
  loadAll()
}

function openRunDialog(row: any) {
  runForm.value = { datasetId: row.id, datasetName: row.name, topK: 5, enableLlmJudge: true }
  runDialogVisible.value = true
}

async function startRun() {
  await apiRequest('/api/v1/admin/evaluation/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      datasetId: runForm.value.datasetId,
      topK: runForm.value.topK,
      enableLlmJudge: runForm.value.enableLlmJudge
    })
  })
  runDialogVisible.value = false
  ElMessage.success('已启动并发评测任务，正在后台执行...')
  loadAll()
}

async function viewRunDetail(runId: string) {
  activeRun.value = await apiRequest(`/api/v1/admin/evaluation/runs/${runId}`)
}

async function deleteRun(runId: string) {
  await apiRequest(`/api/v1/admin/evaluation/runs/${runId}`, { method: 'DELETE' })
  if (activeRun.value?.id === runId) activeRun.value = null
  loadAll()
}

watch(() => appStore.kbId, loadAll)
onMounted(loadAll)
onUnmounted(() => { if (pollTimer) clearInterval(pollTimer) })
</script>
