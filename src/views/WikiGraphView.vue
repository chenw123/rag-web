<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">Wiki 百科与知识图谱</h2>
        <p class="page-subtitle">复刻 WeKnora 双模式：左侧 Wiki 树阅读器 + ECharts 可拖拽缩放知识图谱（PG / Neo4j 双引擎）</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <el-select v-model="selectedDocId" size="small" style="width:240px" placeholder="选择已入库文档">
          <el-option v-for="d in docs" :key="d.id" :label="`${d.title} (${d.status})`" :value="d.id" />
        </el-select>
        <el-button size="small" type="primary" :loading="generating" @click="generateWiki">生成 Wiki</el-button>
        <el-button size="small" :loading="extracting" @click="extractGraph">抽取知识图谱</el-button>
        <el-tag :type="neo4jConnected ? 'success' : 'info'" size="small">{{ neo4jConnected ? 'Neo4j + PG 双写' : 'PostgreSQL 图谱' }}</el-tag>
      </div>
    </div>

    <el-tabs v-model="activeTab">
      <!-- Wiki 目录浏览器 -->
      <el-tab-pane label="Wiki 百科浏览器" name="wiki">
        <div class="wiki-layout">
          <el-card shadow="never" class="wiki-sidebar">
            <div v-for="w in wikis" :key="w.id" class="wiki-nav-item" :class="{ active: activeWiki?.id === w.id }" @click="activeWiki = w">
              <div style="font-weight:600;font-size:13px">{{ w.title }}</div>
              <div style="font-size:11px;color:#64748b">v{{ w.version }} · {{ (w.linkedTopics || []).length }} 个关联主题</div>
            </div>
            <el-empty v-if="!wikis.length" description="暂无 Wiki 页面" :image-size="50" />
          </el-card>
          <el-card shadow="never" class="wiki-reader">
            <template v-if="activeWiki">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
                <div>
                  <h3 style="margin:0">{{ activeWiki.title }} <el-tag size="small">v{{ activeWiki.version }}</el-tag></h3>
                  <div style="margin-top:6px">
                    <el-tag v-for="t in (activeWiki.linkedTopics || [])" :key="t" size="small" effect="plain" style="margin-right:6px;cursor:pointer" @click="jumpToGraph(t)">
                      [[{{ t }}]]
                    </el-tag>
                  </div>
                </div>
                <el-button type="danger" plain size="small" @click="deleteWiki(activeWiki.id)">删除页面</el-button>
              </div>
              <div class="markdown-body" v-html="renderMd(activeWiki.contentMarkdown)"></div>
            </template>
            <el-empty v-else description="请选择左侧 Wiki 页面阅读" />
          </el-card>
        </div>
      </el-tab-pane>

      <!-- ECharts 交互式知识图谱 -->
      <el-tab-pane label="交互式知识图谱" name="graph">
        <el-card shadow="never" style="margin-bottom:12px">
          <div style="display:flex;gap:10px;align-items:center">
            <el-input v-model="graphKw" size="small" placeholder="搜索实体或关系（留空展示全图）..." style="width:260px" clearable @keyup.enter="searchGraph" />
            <el-button size="small" type="primary" @click="searchGraph">图谱检索</el-button>
            <el-button size="small" @click="graphKw = ''; loadGraph()">重置全图</el-button>
            <span style="font-size:12px;color:#64748b">支持鼠标滚轮缩放、拖拽画布与节点，点击节点可聚焦相关三元组</span>
          </div>
        </el-card>
        <el-row :gutter="14">
          <el-col :span="15">
            <el-card shadow="never" body-style="padding:8px">
              <div ref="chartRef" style="width:100%;height:520px"></div>
            </el-card>
          </el-col>
          <el-col :span="9">
            <el-card shadow="never" style="height:538px;overflow-y:auto">
              <template #header><strong>实体关系明细 ({{ relations.length }})</strong></template>
              <div v-for="(r, i) in relations" :key="i" class="rel-item">
                <div class="rel-title">{{ r.sourceEntity }} <span class="rel-type">—[{{ r.relationType }}]→</span> {{ r.targetEntity }}</div>
                <div class="rel-ev">{{ r.evidence }}</div>
              </div>
              <el-empty v-if="!relations.length" description="暂无图谱数据" />
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import { marked } from 'marked'
import * as echarts from 'echarts'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

const activeTab = ref('wiki')
const docs = ref<any[]>([])
const selectedDocId = ref('')
const wikis = ref<any[]>([])
const activeWiki = ref<any>(null)
const entities = ref<any[]>([])
const relations = ref<any[]>([])
const neo4jConnected = ref(false)
const graphKw = ref('')
const generating = ref(false)
const extracting = ref(false)
const chartRef = ref<HTMLElement | null>(null)
let chart: echarts.ECharts | null = null

const renderMd = (t: string) => marked.parse(t || '') as string

async function loadAll() {
  const [docRes, wikiRes] = await Promise.all([
    apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/documents?page=1&size=100`),
    apiRequest<any[]>(`/api/v1/admin/kbs/${appStore.kbId}/wiki`)
  ])
  docs.value = docRes.items || []
  if (docs.value.length && !selectedDocId.value) selectedDocId.value = docs.value[0].id
  wikis.value = wikiRes || []
  if (wikis.value.length && !activeWiki.value) activeWiki.value = wikis.value[0]
  await loadGraph()
}

async function loadGraph() {
  const g = await apiRequest<any>(`/api/v1/admin/kbs/${appStore.kbId}/graph?limit=100`)
  neo4jConnected.value = !!g.neo4jConnected
  entities.value = g.entities || []
  relations.value = g.relations || []
  if (activeTab.value === 'graph') renderChart()
}

async function searchGraph() {
  if (!graphKw.value.trim()) return loadGraph()
  relations.value = await apiRequest<any[]>(`/api/v1/admin/kbs/${appStore.kbId}/graph/search?keyword=${encodeURIComponent(graphKw.value.trim())}`)
  renderChart()
}

async function generateWiki() {
  if (!selectedDocId.value) return ElMessage.warning('请先选择文档')
  generating.value = true
  try {
    const page = await apiRequest<any>(`/api/v1/admin/documents/${selectedDocId.value}/wiki/generate`, { method: 'POST' })
    ElMessage.success('Wiki 生成完成')
    await loadAll()
    activeWiki.value = page
    activeTab.value = 'wiki'
  } finally { generating.value = false }
}

async function extractGraph() {
  if (!selectedDocId.value) return ElMessage.warning('请先选择文档')
  extracting.value = true
  try {
    const res = await apiRequest<any>(`/api/v1/admin/documents/${selectedDocId.value}/graph/extract`, { method: 'POST' })
    ElMessage.success(`抽取完成：${res.extractedEntities} 实体 / ${res.extractedRelations} 关系`)
    activeTab.value = 'graph'
    await loadGraph()
  } finally { extracting.value = false }
}

async function deleteWiki(id: string) {
  await apiRequest(`/api/v1/admin/wiki/${id}`, { method: 'DELETE' })
  activeWiki.value = null
  loadAll()
}

function jumpToGraph(topic: string) {
  graphKw.value = topic
  activeTab.value = 'graph'
  nextTick(searchGraph)
}

async function renderChart() {
  await nextTick()
  if (!chartRef.value) return
  if (!chart) chart = echarts.init(chartRef.value)
  const typeMap = new Map<string, string>()
  entities.value.forEach(e => typeMap.set(e.name, e.entityType || 'Concept'))
  const catNames = ['System', 'Concept', 'Role', 'Policy', 'ErrorCode', 'Tool']
  const nodeMap = new Map<string, any>()
  relations.value.forEach(r => {
    [r.sourceEntity, r.targetEntity].forEach(name => {
      if (!nodeMap.has(name)) {
        const t = typeMap.get(name) || 'Concept'
        const catIdx = Math.max(0, catNames.indexOf(t))
        nodeMap.set(name, { name, category: catIdx, symbolSize: 34 })
      }
    })
  })
  const nodes = Array.from(nodeMap.values())
  const links = relations.value.map(r => ({ source: r.sourceEntity, target: r.targetEntity, value: r.relationType }))

  chart.setOption({
    tooltip: {},
    legend: [{ data: catNames, bottom: 4 }],
    series: [{
      type: 'graph',
      layout: 'force',
      roam: true,
      draggable: true,
      categories: catNames.map(name => ({ name })),
      data: nodes,
      links,
      edgeSymbol: ['none', 'arrow'],
      edgeLabel: { show: true, fontSize: 10, formatter: (p: any) => p.data.value },
      label: { show: true, position: 'bottom', fontSize: 11 },
      force: { repulsion: 260, edgeLength: [90, 150] },
      lineStyle: { color: '#94a3b8', curveness: 0.12 }
    }]
  })
  chart.off('click')
  chart.on('click', (p: any) => {
    if (p.dataType === 'node' && p.name) {
      graphKw.value = p.name
      searchGraph()
    }
  })
}

watch(activeTab, v => { if (v === 'graph') renderChart() })
watch(() => appStore.kbId, loadAll)
onMounted(loadAll)
</script>

<style scoped>
.wiki-layout { display: grid; grid-template-columns: 260px 1fr; gap: 14px; min-height: 540px; }
.wiki-nav-item { padding: 10px 12px; border-radius: 8px; cursor: pointer; margin-bottom: 6px; border: 1px solid transparent; }
.wiki-nav-item:hover { background: #f8fafc; }
.wiki-nav-item.active { background: #eff6ff; border-color: #bfdbfe; }
.rel-item { border-left: 3px solid #2563eb; background: #f8fafc; padding: 8px 10px; border-radius: 6px; margin-bottom: 8px; font-size: 12.5px; }
.rel-title { font-weight: 600; color: #0f172a; }
.rel-type { color: #b8863b; font-weight: 500; }
.rel-ev { color: #64748b; margin-top: 3px; font-size: 12px; }
</style>
