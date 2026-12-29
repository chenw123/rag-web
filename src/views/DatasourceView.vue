<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">外部数据源自动同步（Datasource）</h2>
        <p class="page-subtitle">定时从 Notion、Confluence、飞书云文档、钉钉文档、语雀、Git 仓库、本地/共享目录、数据库拉取文档并做 SHA-256 增量 Diff 入库</p>
      </div>
      <div style="display:flex;gap:8px">
        <el-button type="primary" @click="openNew">+ 新增数据源连接器</el-button>
        <el-button @click="loadAll">刷新</el-button>
      </div>
    </div>

    <el-card shadow="never">
      <el-table :data="list" stripe size="small">
        <el-table-column label="数据源名称" min-width="180">
          <template #default="{ row }">
            <div style="font-weight:600">{{ row.name }}</div>
            <div style="font-size:11px;color:#64748b">归档目录：{{ row.folderPath || '/' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="连接器类型" width="150">
          <template #default="{ row }">
            <el-tag size="small">{{ typeName(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="定时周期" width="110">
          <template #default="{ row }">
            {{ row.syncIntervalMinutes > 0 ? `每 ${row.syncIntervalMinutes} 分钟` : '仅手动' }}
          </template>
        </el-table-column>
        <el-table-column label="自动同步" width="90">
          <template #default="{ row }">
            <el-switch :model-value="row.enabled" @change="(v: any) => toggle(row, Boolean(v))" />
          </template>
        </el-table-column>
        <el-table-column label="最近同步状态与结果" min-width="240">
          <template #default="{ row }">
            <el-tag :type="row.lastStatus === 'SUCCESS' ? 'success' : (row.lastStatus === 'FAILED' ? 'danger' : (row.running ? 'warning' : 'info'))" size="small">
              {{ row.running ? 'RUNNING' : row.lastStatus }}
            </el-tag>
            <div style="font-size:11px;color:#475569;margin-top:3px">{{ row.lastSummary || '尚未同步' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button link size="small" type="success" :disabled="row.running" @click="syncNow(row)">立即同步</el-button>
            <el-button link size="small" type="primary" @click="viewRuns(row)">同步日志</el-button>
            <el-button link size="small" @click="editItem(row)">编辑</el-button>
            <el-button link size="small" type="danger" @click="removeItem(row.id)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!list.length" description="暂无外部数据源，点击右上角添加连接器" :image-size="60" />
    </el-card>

    <!-- 新建/编辑数据源弹窗 -->
    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑数据源连接器' : '新增数据源连接器'" width="640px">
      <el-form label-position="top" size="small">
        <el-row :gutter="10">
          <el-col :span="12">
            <el-form-item label="数据源名称"><el-input v-model="form.name" placeholder="如：研发部 GitLab 文档库" /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="连接器类型">
              <el-select v-model="form.type" style="width:100%" @change="onTypeChange">
                <el-option v-for="t in types" :key="t.type" :label="`${t.displayName} (${t.type})`" :value="t.type" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>

        <!-- 按类型动态渲染连接参数 -->
        <template v-if="form.type === 'NOTION'">
          <el-form-item label="搜索过滤关键词（留空同步全部授权页面）"><el-input v-model="form.config.query" /></el-form-item>
          <el-form-item label="Notion Integration Token（AES 加密存储，编辑留空不覆盖）"><el-input v-model="form.secret" type="password" show-password placeholder="secret_..." /></el-form-item>
        </template>

        <template v-else-if="form.type === 'CONFLUENCE'">
          <el-row :gutter="10">
            <el-col :span="14"><el-form-item label="Confluence Base URL"><el-input v-model="form.config.baseUrl" placeholder="https://wiki.company.com" /></el-form-item></el-col>
            <el-col :span="10"><el-form-item label="Space Key"><el-input v-model="form.config.spaceKey" placeholder="TECH" /></el-form-item></el-col>
          </el-row>
          <el-row :gutter="10">
            <el-col :span="12"><el-form-item label="账号邮箱/用户名（Bearer 模式可留空）"><el-input v-model="form.config.username" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="API Token / 密码"><el-input v-model="form.secret" type="password" show-password /></el-form-item></el-col>
          </el-row>
        </template>

        <template v-else-if="form.type === 'FEISHU'">
          <el-row :gutter="10">
            <el-col :span="12"><el-form-item label="飞书 App ID"><el-input v-model="form.config.appId" placeholder="cli_..." /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="飞书 App Secret"><el-input v-model="form.secret" type="password" show-password /></el-form-item></el-col>
          </el-row>
          <el-form-item label="目标文件夹 Folder Token"><el-input v-model="form.config.folderToken" placeholder="fldcn..." /></el-form-item>
        </template>

        <template v-else-if="form.type === 'DINGTALK'">
          <el-row :gutter="10">
            <el-col :span="12"><el-form-item label="钉钉 AppKey"><el-input v-model="form.config.appKey" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="钉钉 AppSecret"><el-input v-model="form.secret" type="password" show-password /></el-form-item></el-col>
          </el-row>
          <el-row :gutter="10">
            <el-col :span="12"><el-form-item label="知识库 Workspace ID"><el-input v-model="form.config.workspaceId" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="操作人 UnionId (operatorId)"><el-input v-model="form.config.operatorId" /></el-form-item></el-col>
          </el-row>
        </template>

        <template v-else-if="form.type === 'YUQUE'">
          <el-row :gutter="10">
            <el-col :span="12"><el-form-item label="语雀地址"><el-input v-model="form.config.baseUrl" placeholder="https://www.yuque.com" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="知识库 Namespace (org/repo)"><el-input v-model="form.config.namespace" placeholder="team/docs" /></el-form-item></el-col>
          </el-row>
          <el-form-item label="X-Auth-Token"><el-input v-model="form.secret" type="password" show-password /></el-form-item>
        </template>

        <template v-else-if="form.type === 'GIT'">
          <el-row :gutter="10">
            <el-col :span="8">
              <el-form-item label="平台">
                <el-select v-model="form.config.provider" style="width:100%">
                  <el-option label="GitHub" value="github" />
                  <el-option label="GitLab (支持内网自建)" value="gitlab" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="16"><el-form-item label="API 地址（GitLab 如 https://git.company.com/api/v4）"><el-input v-model="form.config.apiBaseUrl" placeholder="留空使用默认官方 API" /></el-form-item></el-col>
          </el-row>
          <el-row :gutter="10">
            <el-col :span="10"><el-form-item label="仓库 (owner/repo)"><el-input v-model="form.config.repo" placeholder="org/knowledge-docs" /></el-form-item></el-col>
            <el-col :span="6"><el-form-item label="分支"><el-input v-model="form.config.branch" placeholder="main" /></el-form-item></el-col>
            <el-col :span="8"><el-form-item label="子目录前缀（可选）"><el-input v-model="form.config.pathPrefix" placeholder="docs" /></el-form-item></el-col>
          </el-row>
          <el-form-item label="Access Token（私有仓库必填）"><el-input v-model="form.secret" type="password" show-password /></el-form-item>
        </template>

        <template v-else-if="form.type === 'LOCAL_DIR'">
          <el-form-item label="本地或挂载共享盘目录路径 (baseDir)">
            <el-input v-model="form.config.baseDir" placeholder="如 D:\docs 或 \\NAS\质量文档" />
          </el-form-item>
          <el-row :gutter="10">
            <el-col :span="14"><el-form-item label="允许扩展名（逗号分隔，留空默认全部文档）"><el-input v-model="form.config.extensions" placeholder="pdf,docx,md,xlsx" /></el-form-item></el-col>
            <el-col :span="10"><el-form-item label="最大递归深度"><el-input-number v-model="form.config.maxDepth" :min="1" :max="10" /></el-form-item></el-col>
          </el-row>
        </template>

        <template v-else-if="form.type === 'JDBC_DB'">
          <el-form-item label="JDBC URL"><el-input v-model="form.config.jdbcUrl" placeholder="jdbc:postgresql://127.0.0.1:5432/biz_db" /></el-form-item>
          <el-row :gutter="10">
            <el-col :span="12"><el-form-item label="数据库用户名"><el-input v-model="form.config.username" /></el-form-item></el-col>
            <el-col :span="12"><el-form-item label="数据库密码"><el-input v-model="form.secret" type="password" show-password /></el-form-item></el-col>
          </el-row>
          <el-form-item label="只读 SELECT SQL（建议包含 id, title, content 列）">
            <el-input v-model="form.config.sql" type="textarea" :rows="3" placeholder="SELECT id, title, content FROM kb_articles WHERE status = 'PUBLISHED'" />
          </el-form-item>
        </template>

        <el-divider style="margin:10px 0" />
        <el-row :gutter="10">
          <el-col :span="8"><el-form-item label="归档目录前缀"><el-input v-model="form.folderPath" placeholder="/外部同步" /></el-form-item></el-col>
          <el-col :span="8"><el-form-item label="自动附加标签"><el-input v-model="form.tagsText" placeholder="外部同步,wiki" /></el-form-item></el-col>
          <el-col :span="8"><el-form-item label="定时同步间隔(分钟，0=手动)"><el-input-number v-model="form.syncIntervalMinutes" :min="0" :max="10080" /></el-form-item></el-col>
        </el-row>
        <div v-if="testMsg" style="font-size:12px;margin-top:4px" :style="{ color: testOk ? '#059669' : '#dc2626' }">{{ testMsg }}</div>
      </el-form>
      <template #footer>
        <el-button @click="testConn" :loading="testing">测试连通性</el-button>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveItem">保存数据源</el-button>
      </template>
    </el-dialog>

    <!-- 同步历史日志抽屉 -->
    <el-drawer v-model="runsVisible" :title="`同步运行历史：${activeDsName}`" size="560px">
      <el-table :data="runs" stripe size="small">
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 'COMPLETED' ? 'success' : (row.status === 'FAILED' ? 'danger' : 'warning')" size="small">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="增量 Diff 统计" min-width="200">
          <template #default="{ row }">
            新增 {{ row.addedCount }} · 更新 {{ row.updatedCount }} · 跳过 {{ row.skippedCount }} · 失败 {{ row.failedCount }}
            <div v-if="row.errorMessage" style="font-size:11px;color:#dc2626">{{ row.errorMessage }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="startedAt" label="开始时间" width="160" show-overflow-tooltip />
      </el-table>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

const types = ref<any[]>([])
const list = ref<any[]>([])
const dialogVisible = ref(false)
const testing = ref(false)
const testMsg = ref('')
const testOk = ref(true)
const form = ref<any>({
  id: '', name: '', type: 'LOCAL_DIR', config: { maxDepth: 5 }, secret: '',
  folderPath: '/', tagsText: '', syncIntervalMinutes: 60, enabled: true
})

const runsVisible = ref(false)
const activeDsName = ref('')
const runs = ref<any[]>([])

const typeName = (t: string) => types.value.find(x => x.type === t)?.displayName || t

async function loadAll() {
  const [ts, ds] = await Promise.all([
    apiRequest<any[]>('/api/v1/admin/datasources/types'),
    apiRequest<any[]>(`/api/v1/admin/datasources?kbId=${appStore.kbId}`)
  ])
  types.value = ts || []
  list.value = ds || []
}

function openNew() {
  testMsg.value = ''
  form.value = {
    id: '', name: '', type: 'LOCAL_DIR', config: { maxDepth: 5, provider: 'github', branch: 'main' },
    secret: '', folderPath: '/外部同步', tagsText: '', syncIntervalMinutes: 60, enabled: true
  }
  dialogVisible.value = true
}

function editItem(row: any) {
  testMsg.value = ''
  form.value = {
    id: row.id,
    name: row.name,
    type: row.type,
    config: { ...(row.config || {}) },
    secret: '',
    folderPath: row.folderPath || '/',
    tagsText: (row.tags || []).join(','),
    syncIntervalMinutes: row.syncIntervalMinutes ?? 60,
    enabled: row.enabled
  }
  dialogVisible.value = true
}

function onTypeChange() {
  testMsg.value = ''
  if (form.value.type === 'GIT') {
    form.value.config = { provider: 'github', branch: 'main', ...form.value.config }
  } else if (form.value.type === 'LOCAL_DIR') {
    form.value.config = { maxDepth: 5, ...form.value.config }
  }
}

async function testConn() {
  testing.value = true
  testMsg.value = '正在测试连接...'
  try {
    const res = await apiRequest<any>('/api/v1/admin/datasources/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: form.value.id || undefined,
        type: form.value.type,
        config: form.value.config,
        secret: form.value.secret
      })
    })
    testOk.value = true
    testMsg.value = `✅ ${res.detail} (${res.latencyMs}ms)`
  } catch (e: any) {
    testOk.value = false
    testMsg.value = `❌ ${e.message}`
  } finally {
    testing.value = false
  }
}

async function saveItem() {
  await apiRequest('/api/v1/admin/datasources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: form.value.id || undefined,
      kbId: appStore.kbId,
      name: form.value.name,
      type: form.value.type,
      config: form.value.config,
      secret: form.value.secret,
      folderPath: form.value.folderPath,
      tags: (form.value.tagsText || '').split(/[,，]/).map((s: string) => s.trim()).filter(Boolean),
      syncIntervalMinutes: form.value.syncIntervalMinutes,
      enabled: form.value.enabled
    })
  })
  dialogVisible.value = false
  ElMessage.success('数据源已保存')
  loadAll()
}

async function toggle(row: any, enabled: boolean) {
  await apiRequest(`/api/v1/admin/datasources/${row.id}/toggle`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled })
  })
  row.enabled = enabled
}

async function syncNow(row: any) {
  const res = await apiRequest<any>(`/api/v1/admin/datasources/${row.id}/sync`, { method: 'POST' })
  ElMessage.success(res.message || '已启动同步')
  loadAll()
}

async function viewRuns(row: any) {
  activeDsName.value = row.name
  runs.value = await apiRequest<any[]>(`/api/v1/admin/datasources/${row.id}/runs`)
  runsVisible.value = true
}

async function removeItem(id: string) {
  await apiRequest(`/api/v1/admin/datasources/${id}`, { method: 'DELETE' })
  ElMessage.success('已删除数据源')
  loadAll()
}

watch(() => appStore.kbId, loadAll)
onMounted(loadAll)
</script>
