<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">企业级空间治理、API Key、审计日志与问答复盘</h2>
        <p class="page-subtitle">4 级 RBAC 共享空间、细粒度范围 API Key、AOP 操作审计与 Token 消耗复盘</p>
      </div>
    </div>

    <el-tabs v-model="tab">
      <!-- 1. 问答质量复盘 & Token 消耗 -->
      <el-tab-pane label="问答复盘 & Token 统计" name="review">
        <el-card shadow="never" style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
            <div style="display:flex;gap:10px;align-items:center">
              <el-input v-model="revKw" size="small" placeholder="搜索历史提问..." style="width:200px" @keyup.enter="loadReview" />
              <el-checkbox v-model="onlyNoCit" @change="loadReview">仅看无引用/拒答</el-checkbox>
              <el-button size="small" @click="loadReview">查询</el-button>
            </div>
            <div style="font-size:13px;color:#334155">
              总提问 <strong>{{ revStats.total_queries ?? 0 }}</strong> · 拒答 <strong>{{ revStats.no_citation_queries ?? 0 }}</strong> · 平均耗时 <strong>{{ revStats.avg_latency_ms ?? 0 }}ms</strong> · 总 Token <strong>{{ revStats.total_tokens ?? 0 }}</strong>
            </div>
          </div>
        </el-card>
        <el-table :data="revLogs" size="small" stripe border>
          <el-table-column prop="question" label="用户提问" min-width="200" />
          <el-table-column prop="answer" label="模型回答" min-width="300" show-overflow-tooltip />
          <el-table-column prop="citationCount" label="引用数" width="80" />
          <el-table-column prop="latencyMs" label="耗时(ms)" width="90" />
        </el-table>
      </el-tab-pane>

      <!-- 2. 4 级 RBAC 共享空间 -->
      <el-tab-pane label="4 级 RBAC 共享空间" name="rbac">
        <el-row :gutter="14">
          <el-col :span="9">
            <el-card shadow="never">
              <template #header><strong>添加/调整成员角色</strong></template>
              <el-form label-position="top" size="small">
                <el-form-item label="共享空间">
                  <el-select v-model="activeWs" style="width:100%" @change="loadMembers">
                    <el-option v-for="w in workspaces" :key="w.id" :label="`${w.name} (${w.id})`" :value="w.id" />
                  </el-select>
                </el-form-item>
                <el-form-item label="用户 ID"><el-input v-model="memberForm.userId" placeholder="如 user_1001" /></el-form-item>
                <el-form-item label="RBAC 角色">
                  <el-select v-model="memberForm.role" style="width:100%">
                    <el-option value="OWNER" label="OWNER（所有者）" />
                    <el-option value="ADMIN" label="ADMIN（管理员）" />
                    <el-option value="CONTRIBUTOR" label="CONTRIBUTOR（协作者）" />
                    <el-option value="VIEWER" label="VIEWER（只读访客）" />
                  </el-select>
                </el-form-item>
                <el-button type="primary" @click="saveMember">授予角色</el-button>
              </el-form>
            </el-card>
          </el-col>
          <el-col :span="15">
            <el-card shadow="never">
              <template #header><strong>空间成员列表</strong></template>
              <el-table :data="members" size="small" stripe>
                <el-table-column prop="user_id" label="用户 ID" />
                <el-table-column prop="role" label="角色" width="140" />
                <el-table-column label="操作" width="90"><template #default="{ row }"><el-button link type="danger" size="small" @click="removeMember(row.user_id)">移除</el-button></template></el-table-column>
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- 3. 细粒度范围 API Key -->
      <el-tab-pane label="细粒度 API Key" name="apikey">
        <el-card shadow="never" style="margin-bottom:12px">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <el-input v-model="keyForm.name" size="small" placeholder="API Key 名称（如 Cursor MCP）" style="width:200px" />
            <el-checkbox-group v-model="keyForm.scopes" size="small">
              <el-checkbox value="chat">chat</el-checkbox>
              <el-checkbox value="mcp">mcp</el-checkbox>
              <el-checkbox value="admin">admin</el-checkbox>
            </el-checkbox-group>
            <el-button type="primary" size="small" @click="issueKey">签发新密钥</el-button>
          </div>
          <el-alert v-if="issuedPlainKey" type="success" :closable="false" style="margin-top:10px" :title="`新签发密钥（仅展示一次，请立即复制）：${issuedPlainKey}`" />
        </el-card>
        <el-table :data="apiKeys" size="small" stripe border>
          <el-table-column prop="name" label="名称" width="180" />
          <el-table-column prop="keyPrefix" label="密钥前缀" width="150" />
          <el-table-column label="权限范围"><template #default="{ row }">{{ (row.scopes || []).join(', ') }}</template></el-table-column>
          <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag :type="row.enabled ? 'success' : 'info'" size="small">{{ row.enabled ? '有效' : '已吊销' }}</el-tag></template></el-table-column>
          <el-table-column label="操作" width="90"><template #default="{ row }"><el-button v-if="row.enabled" link type="danger" size="small" @click="revokeKey(row.id)">吊销</el-button></template></el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 4. 操作审计日志 -->
      <el-tab-pane label="AOP 操作审计日志" name="audit">
        <el-table :data="auditLogs" size="small" stripe border>
          <el-table-column prop="user_id" label="操作人" width="130" />
          <el-table-column prop="http_method" label="方法" width="80" />
          <el-table-column prop="request_uri" label="请求路径" min-width="220" show-overflow-tooltip />
          <el-table-column prop="action" label="动作" min-width="180" show-overflow-tooltip />
          <el-table-column prop="status" label="结果" width="90" />
          <el-table-column prop="duration_ms" label="耗时(ms)" width="90" />
        </el-table>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

const tab = ref('review')
const revKw = ref('')
const onlyNoCit = ref(false)
const revStats = ref<any>({})
const revLogs = ref<any[]>([])

const workspaces = ref<any[]>([])
const activeWs = ref('default-ws')
const members = ref<any[]>([])
const memberForm = ref({ userId: '', role: 'CONTRIBUTOR' })

const apiKeys = ref<any[]>([])
const keyForm = ref({ name: '', scopes: ['chat', 'mcp'] })
const issuedPlainKey = ref('')
const auditLogs = ref<any[]>([])

async function loadReview() {
  const qs = new URLSearchParams({ kbId: appStore.kbId, page: '1', size: '50' })
  if (revKw.value) qs.set('keyword', revKw.value)
  if (onlyNoCit.value) qs.set('onlyNoCitation', 'true')
  const res = await apiRequest<any>(`/api/v1/chat/review/logs?${qs.toString()}`)
  revStats.value = res.stats || {}
  revLogs.value = res.items || []
}

async function loadMembers() {
  members.value = await apiRequest<any[]>(`/api/v1/admin/workspaces/${activeWs.value}/members`)
}

async function loadAll() {
  await loadReview()
  const [ws, keys, audits] = await Promise.all([
    apiRequest<any[]>('/api/v1/admin/workspaces'),
    apiRequest<any[]>(`/api/v1/admin/api-keys?workspaceId=${activeWs.value}`),
    apiRequest<any[]>('/api/v1/admin/audit-logs?limit=80')
  ])
  workspaces.value = ws || []
  apiKeys.value = keys || []
  auditLogs.value = audits || []
  await loadMembers()
}

async function saveMember() {
  if (!memberForm.value.userId.trim()) return
  await apiRequest(`/api/v1/admin/workspaces/${activeWs.value}/members`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(memberForm.value)
  })
  memberForm.value.userId = ''
  ElMessage.success('成员角色已更新')
  loadMembers()
}
async function removeMember(uid: string) {
  await apiRequest(`/api/v1/admin/workspaces/${activeWs.value}/members/${uid}`, { method: 'DELETE' })
  loadMembers()
}

async function issueKey() {
  if (!keyForm.value.name.trim()) return ElMessage.warning('请输入密钥名称')
  const res = await apiRequest<any>('/api/v1/admin/api-keys', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId: activeWs.value, name: keyForm.value.name, scopes: keyForm.value.scopes })
  })
  issuedPlainKey.value = res.apiKey
  keyForm.value.name = ''
  loadAll()
}
async function revokeKey(id: string) {
  await apiRequest(`/api/v1/admin/api-keys/${id}`, { method: 'DELETE' })
  loadAll()
}

watch(() => appStore.kbId, loadReview)
onMounted(loadAll)
</script>
