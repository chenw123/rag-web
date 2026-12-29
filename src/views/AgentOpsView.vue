<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">MCP 生态 / 业务工具 / 审批 / 定时自动化</h2>
        <p class="page-subtitle">复刻 WeKnora 智能体控制台：管理内置 MCP 端点、外部 MCP Client、自定义 HTTP 工具、HITL 审批与 Cron 任务</p>
      </div>
    </div>

    <el-tabs v-model="tab">
      <!-- 1. MCP Server & Client -->
      <el-tab-pane label="MCP Server & Client" name="mcp">
        <el-alert
          type="info"
          :closable="false"
          style="margin-bottom:14px"
          :title="`内置 MCP Streamable HTTP 端点：POST ${origin}/mcp/${appStore.kbId}（支持 Cursor / Claude Desktop 通过细粒度 API Key 直接接入）`"
        />
        <el-row :gutter="14">
          <el-col :span="9">
            <el-card shadow="never">
              <template #header><strong>注册外部 MCP Server (Client)</strong></template>
              <el-form label-position="top" size="small">
                <el-form-item label="服务名称"><el-input v-model="mcpForm.name" placeholder="如 internal_erp" /></el-form-item>
                <el-form-item label="MCP HTTP URL"><el-input v-model="mcpForm.endpointUrl" placeholder="https://mcp.example.com/mcp" /></el-form-item>
                <el-form-item label="Bearer Token（可选）"><el-input v-model="mcpForm.authToken" type="password" /></el-form-item>
                <el-button type="primary" @click="saveMcp">注册并自动发现工具</el-button>
              </el-form>
            </el-card>
          </el-col>
          <el-col :span="15">
            <el-card shadow="never">
              <template #header><strong>已接入外部 MCP 服务 ({{ mcpServers.length }})</strong></template>
              <el-table :data="mcpServers" size="small" stripe>
                <el-table-column prop="name" label="服务名" width="140" />
                <el-table-column prop="endpointUrl" label="端点地址" show-overflow-tooltip />
                <el-table-column label="已发现工具数" width="110"><template #default="{ row }">{{ (row.tools || []).length }}</template></el-table-column>
                <el-table-column label="操作" width="80"><template #default="{ row }"><el-button link type="danger" size="small" @click="delMcp(row.id)">删除</el-button></template></el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- 2. 自定义业务 HTTP 工具 -->
      <el-tab-pane label="自定义业务 HTTP 工具" name="tools">
        <el-row :gutter="14">
          <el-col :span="9">
            <el-card shadow="never">
              <template #header><strong>注册自定义业务 API 工具</strong></template>
              <el-form label-position="top" size="small">
                <el-form-item label="工具标识"><el-input v-model="toolForm.name" placeholder="query_order_status" /></el-form-item>
                <el-form-item label="用途描述（供 Agent 决策）"><el-input v-model="toolForm.description" type="textarea" :rows="2" /></el-form-item>
                <el-form-item label="HTTP 方法">
                  <el-select v-model="toolForm.httpMethod" style="width:100%">
                    <el-option value="POST" label="POST" /><el-option value="GET" label="GET" /><el-option value="PUT" label="PUT" />
                  </el-select>
                </el-form-item>
                <el-form-item label="接口 URL"><el-input v-model="toolForm.endpointUrl" placeholder="http://127.0.0.1:8080/api/..." /></el-form-item>
                <el-checkbox v-model="toolForm.requireApproval">敏感工具：调用前需人工审批 (HITL)</el-checkbox>
                <div style="margin-top:10px"><el-button type="primary" @click="saveCustomTool">保存工具</el-button></div>
              </el-form>
            </el-card>
          </el-col>
          <el-col :span="15">
            <el-card shadow="never">
              <template #header><strong>已注册业务工具 ({{ customTools.length }})</strong></template>
              <el-table :data="customTools" size="small" stripe>
                <el-table-column prop="toolKey" label="工具名" width="160" />
                <el-table-column prop="httpMethod" label="方法" width="70" />
                <el-table-column prop="endpointUrl" label="端点" show-overflow-tooltip />
                <el-table-column label="人工审批" width="90">
                  <template #default="{ row }"><el-tag :type="row.requireApproval ? 'warning' : 'info'" size="small">{{ row.requireApproval ? '需审批' : '自动' }}</el-tag></template>
                </el-table-column>
                <el-table-column label="操作" width="80"><template #default="{ row }"><el-button link type="danger" size="small" @click="delCustomTool(row.id)">删除</el-button></template></el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- 3. 敏感工具 HITL 审批队列 -->
      <el-tab-pane label="敏感工具审批 (HITL)" name="approvals">
        <el-card shadow="never">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>审批记录</strong>
              <el-button size="small" @click="loadAll">刷新审批队列</el-button>
            </div>
          </template>
          <el-table :data="approvals" size="small" stripe>
            <el-table-column prop="toolName" label="敏感工具" width="180" />
            <el-table-column prop="arguments" label="调用参数" show-overflow-tooltip />
            <el-table-column prop="userId" label="发起人" width="120" />
            <el-table-column label="状态" width="100">
              <template #default="{ row }"><el-tag :type="row.status === 'PENDING' ? 'warning' : (row.status === 'APPROVED' ? 'success' : 'danger')" size="small">{{ row.status }}</el-tag></template>
            </el-table-column>
            <el-table-column label="审批操作" width="160">
              <template #default="{ row }">
                <template v-if="row.status === 'PENDING'">
                  <el-button type="success" size="small" @click="decide(row.id, true)">批准</el-button>
                  <el-button type="danger" size="small" @click="decide(row.id, false)">拒绝</el-button>
                </template>
                <span v-else style="color:#94a3b8;font-size:12px">{{ row.decidedBy || '-' }}</span>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-tab-pane>

      <!-- 4. 定时自动化任务 -->
      <el-tab-pane label="定时自动化 (Automations)" name="auto">
        <el-row :gutter="14">
          <el-col :span="9">
            <el-card shadow="never">
              <template #header><strong>新建定时巡检 / 日报任务</strong></template>
              <el-form label-position="top" size="small">
                <el-form-item label="任务名称"><el-input v-model="autoForm.name" placeholder="每日运维规范巡检汇总" /></el-form-item>
                <el-form-item label="Cron 表达式 (6位: 秒 分 时 日 月 周)"><el-input v-model="autoForm.cronExpr" /></el-form-item>
                <el-form-item label="执行模式">
                  <el-select v-model="autoForm.mode" style="width:100%">
                    <el-option value="AGENT" label="ReAct Agent 深度执行" /><el-option value="RAG" label="普通 RAG 快速问答" />
                  </el-select>
                </el-form-item>
                <el-form-item label="定时执行指令 (Prompt)"><el-input v-model="autoForm.prompt" type="textarea" :rows="4" /></el-form-item>
                <el-button type="primary" @click="createAuto">创建定时任务</el-button>
              </el-form>
            </el-card>
          </el-col>
          <el-col :span="15">
            <el-card shadow="never">
              <template #header><strong>定时任务列表 ({{ autoJobs.length }})</strong></template>
              <el-table :data="autoJobs" size="small" stripe>
                <el-table-column prop="name" label="任务名" min-width="150" />
                <el-table-column prop="cron_expr" label="Cron" width="130" />
                <el-table-column prop="mode" label="模式" width="80" />
                <el-table-column label="操作" width="180">
                  <template #default="{ row }">
                    <el-button link type="primary" size="small" @click="runAutoNow(row.id)">立即运行</el-button>
                    <el-button link size="small" @click="viewRuns(row.id)">运行记录</el-button>
                    <el-button link type="danger" size="small" @click="delAuto(row.id)">删除</el-button>
                  </template>
                </el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="runsVisible" title="自动化运行历史" size="520px">
      <div v-for="r in autoRuns" :key="r.id" style="border:1px solid #e5e7eb;border-radius:8px;padding:10px;margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
          <el-tag :type="r.status === 'SUCCESS' ? 'success' : 'danger'" size="small">{{ r.status }}</el-tag>
          <span>{{ r.duration_ms }} ms</span>
        </div>
        <div style="white-space:pre-wrap;font-size:12.5px">{{ r.output || r.error_message }}</div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

const origin = window.location.origin
const tab = ref('mcp')
const mcpServers = ref<any[]>([])
const customTools = ref<any[]>([])
const approvals = ref<any[]>([])
const autoJobs = ref<any[]>([])
const autoRuns = ref<any[]>([])
const runsVisible = ref(false)

const mcpForm = ref({ name: '', endpointUrl: '', authToken: '' })
const toolForm = ref({ name: '', description: '', httpMethod: 'POST', endpointUrl: '', requireApproval: false })
const autoForm = ref({ name: '', cronExpr: '0 0 9 * * *', mode: 'AGENT', prompt: '' })

async function loadAll() {
  const [m, t, a, j] = await Promise.all([
    apiRequest<any[]>('/api/v1/admin/mcp/servers'),
    apiRequest<any[]>('/api/v1/admin/custom-tools'),
    apiRequest<any[]>('/api/v1/admin/approvals'),
    apiRequest<any[]>(`/api/v1/admin/kbs/${appStore.kbId}/automations`)
  ])
  mcpServers.value = m || []
  customTools.value = t || []
  approvals.value = a || []
  autoJobs.value = j || []
}

async function saveMcp() {
  await apiRequest('/api/v1/admin/mcp/servers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mcpForm.value) })
  mcpForm.value = { name: '', endpointUrl: '', authToken: '' }
  ElMessage.success('外部 MCP 已注册')
  loadAll()
}
async function delMcp(id: string) { await apiRequest(`/api/v1/admin/mcp/servers/${id}`, { method: 'DELETE' }); loadAll() }

async function saveCustomTool() {
  await apiRequest('/api/v1/admin/custom-tools', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toolForm.value) })
  toolForm.value = { name: '', description: '', httpMethod: 'POST', endpointUrl: '', requireApproval: false }
  ElMessage.success('自定义业务工具已保存')
  loadAll()
}
async function delCustomTool(id: string) { await apiRequest(`/api/v1/admin/custom-tools/${id}`, { method: 'DELETE' }); loadAll() }

async function decide(id: string, approved: boolean) {
  await apiRequest(`/api/v1/admin/approvals/${id}/decide`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approved }) })
  ElMessage.success(approved ? '已批准执行' : '已拒绝')
  loadAll()
}

async function createAuto() {
  await apiRequest('/api/v1/admin/automations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...autoForm.value, kbId: appStore.kbId }) })
  autoForm.value.name = ''; autoForm.value.prompt = ''
  ElMessage.success('定时任务已创建')
  loadAll()
}
async function runAutoNow(id: string) {
  ElMessage.info('正在触发执行...')
  await apiRequest(`/api/v1/admin/automations/${id}/run`, { method: 'POST' })
  ElMessage.success('执行完成，可查看运行记录')
}
async function viewRuns(id: string) {
  autoRuns.value = await apiRequest<any[]>(`/api/v1/admin/automations/${id}/runs`)
  runsVisible.value = true
}
async function delAuto(id: string) { await apiRequest(`/api/v1/admin/automations/${id}`, { method: 'DELETE' }); loadAll() }

watch(() => appStore.kbId, loadAll)
onMounted(loadAll)
</script>
