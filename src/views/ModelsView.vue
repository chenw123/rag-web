<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">模型引擎与治理中心</h2>
        <p class="page-subtitle">动态配置主/备 LLM、Embedding、Rerank、VLM、ASR（AES-256-GCM 加密落库），并管理 QPS 限流、每日 Token 预算与自动降级监控</p>
      </div>
      <el-tag type="success">当前向量库驱动：{{ vectorInfo.activeDriver }}（共支持 {{ (vectorInfo.supportedDrivers || []).length }} 种）</el-tag>
    </div>

    <el-tabs v-model="activeTab">
      <el-tab-pane label="模型连接配置（含主备降级）" name="models">
        <el-row :gutter="14">
          <el-col :span="12" v-for="m in models" :key="m.modelType" style="margin-bottom:14px">
            <el-card shadow="never">
              <template #header>
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong>{{ labelMap[m.modelType] || m.modelType }}</strong>
                  <el-tag :type="m.enabled && (m.hasApiKey || isLocal(m.baseUrl)) ? 'success' : 'info'" size="small">
                    {{ m.hasApiKey ? `已配置 (${m.apiKeyMasked})` : (m.enabled ? '本地/免密' : '未启用') }}
                  </el-tag>
                </div>
              </template>
              <el-form label-position="top" size="small">
                <el-checkbox v-if="['LLM_FALLBACK','RERANK','VLM','ASR'].includes(m.modelType)" v-model="m.enabled" style="margin-bottom:8px">
                  {{ m.modelType === 'LLM_FALLBACK' ? '启用主模型异常时自动切换至此备用模型 (Fallback)' : '启用该模型' }}
                </el-checkbox>
                <el-form-item label="Base URL"><el-input v-model="m.baseUrl" placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1" /></el-form-item>
                <el-form-item label="Model 名称"><el-input v-model="m.modelName" /></el-form-item>
                <el-form-item label="API Key（留空保存不覆盖原 Key）"><el-input v-model="m.newApiKey" type="password" show-password placeholder="输入新 Key..." /></el-form-item>
                <div style="display:flex;gap:8px">
                  <el-button v-if="['LLM','LLM_FALLBACK','EMBEDDING','RERANK'].includes(m.modelType)" @click="test(m)">测试连通性</el-button>
                  <el-button type="primary" @click="save(m)">保存并生效</el-button>
                </div>
                <div v-if="m.testMsg" style="margin-top:8px;font-size:12px" :style="{ color: m.testOk ? '#059669' : '#dc2626' }">{{ m.testMsg }}</div>
              </el-form>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>

      <el-tab-pane label="QPS 限流 / Token 配额与自动降级监控" name="governance">
        <el-row :gutter="12" style="margin-bottom:14px">
          <el-col :span="6">
            <el-card shadow="never" body-style="padding:12px 16px">
              <div style="font-size:12px;color:#64748b">当前主对话模型</div>
              <div style="font-size:16px;font-weight:700;margin-top:4px;color:#2563eb">{{ govStatus.primaryModel || '-' }}</div>
            </el-card>
          </el-col>
          <el-col :span="6">
            <el-card shadow="never" body-style="padding:12px 16px">
              <div style="font-size:12px;color:#64748b">备用降级模型 (Fallback)</div>
              <div style="font-size:16px;font-weight:700;margin-top:4px" :style="{ color: govStatus.fallbackEnabled ? '#059669' : '#94a3b8' }">
                {{ govStatus.fallbackEnabled ? govStatus.fallbackModel : '未启用' }}
              </div>
            </el-card>
          </el-col>
          <el-col :span="6">
            <el-card shadow="never" body-style="padding:12px 16px">
              <div style="font-size:12px;color:#64748b">累计自动降级次数</div>
              <div style="font-size:20px;font-weight:700;margin-top:4px;color:#d97706">{{ govStatus.totalFallbackCount ?? 0 }}</div>
            </el-card>
          </el-col>
          <el-col :span="6">
            <el-card shadow="never" body-style="padding:12px 16px">
              <div style="font-size:12px;color:#64748b">累计限流/超额拦截</div>
              <div style="font-size:20px;font-weight:700;margin-top:4px;color:#dc2626">{{ govStatus.totalRateLimitedCount ?? 0 }}</div>
            </el-card>
          </el-col>
        </el-row>

        <el-card shadow="never" style="margin-bottom:14px">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>QPS 限流与每日 Token 预算策略</strong>
              <el-button size="small" type="primary" @click="openPolicyDialog()">+ 新增主体策略</el-button>
            </div>
          </template>
          <el-table :data="policies" stripe size="small">
            <el-table-column prop="subjectKey" label="策略主体 (DEFAULT / user:xxx)" width="200" />
            <el-table-column prop="qpsLimit" label="QPS 上限 (次/秒)" width="140" />
            <el-table-column prop="dailyTokenLimit" label="每日 Token 上限 (0=不限)" width="180" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag :type="row.enabled ? 'success' : 'info'" size="small">{{ row.enabled ? '启用' : '停用' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="description" label="说明" min-width="200" />
            <el-table-column label="操作" width="140" fixed="right">
              <template #default="{ row }">
                <el-button link size="small" type="primary" @click="openPolicyDialog(row)">编辑</el-button>
                <el-button v-if="row.subjectKey !== 'DEFAULT'" link size="small" type="danger" @click="deletePolicy(row.subjectKey)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <el-row :gutter="14">
          <el-col :span="12">
            <el-card shadow="never">
              <template #header><strong>今日 Token 消耗 Top 用户</strong></template>
              <el-table :data="govStatus.topUsersToday || []" stripe size="small">
                <el-table-column prop="user_id" label="用户 ID" />
                <el-table-column prop="query_count" label="提问次数" width="90" />
                <el-table-column prop="total_tokens" label="今日 Token" width="120" />
              </el-table>
            </el-card>
          </el-col>
          <el-col :span="12">
            <el-card shadow="never">
              <template #header><strong>最近主备模型自动降级事件</strong></template>
              <el-table :data="govStatus.recentFallbackEvents || []" stripe size="small">
                <el-table-column prop="time" label="时间" width="160" show-overflow-tooltip />
                <el-table-column label="切换链路" width="180">
                  <template #default="{ row }">{{ row.primaryModel }} → {{ row.fallbackModel }}</template>
                </el-table-column>
                <el-table-column prop="reason" label="触发原因" show-overflow-tooltip />
              </el-table>
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="policyVisible" title="编辑限流与 Token 配额策略" width="440px">
      <el-form label-position="top" size="small">
        <el-form-item label="主体标识（DEFAULT 表示全局默认，或 user:用户名）">
          <el-input v-model="policyForm.subjectKey" :disabled="policyForm.subjectKey === 'DEFAULT' && policyEditing" />
        </el-form-item>
        <el-form-item label="QPS 上限（每秒最大请求数，0 表示不限）">
          <el-input-number v-model="policyForm.qpsLimit" :min="0" :max="1000" />
        </el-form-item>
        <el-form-item label="每日 Token 预算上限（0 表示不限）">
          <el-input-number v-model="policyForm.dailyTokenLimit" :min="0" :step="100000" style="width:220px" />
        </el-form-item>
        <el-form-item><el-checkbox v-model="policyForm.enabled">启用该策略</el-checkbox></el-form-item>
        <el-form-item label="备注说明"><el-input v-model="policyForm.description" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="policyVisible = false">取消</el-button>
        <el-button type="primary" @click="savePolicy">保存策略</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { apiRequest } from '@/api/client'

const labelMap: Record<string, string> = {
  LLM: '主对话大模型 (LLM)',
  LLM_FALLBACK: '备用对话大模型 (Fallback 自动降级)',
  EMBEDDING: '向量模型 (Embedding)',
  RERANK: '重排模型 (Rerank)',
  VLM: '视觉模型 (VLM · AI OCR & 以图搜图)',
  ASR: '语音识别模型 (ASR)'
}

const activeTab = ref('models')
const models = ref<any[]>([])
const vectorInfo = ref<any>({})
const policies = ref<any[]>([])
const govStatus = ref<any>({})
const policyVisible = ref(false)
const policyEditing = ref(false)
const policyForm = ref({ subjectKey: '', qpsLimit: 20, dailyTokenLimit: 2000000, enabled: true, description: '' })

const isLocal = (u: string) => (u || '').includes('127.0.0.1') || (u || '').includes('localhost')

async function load() {
  const [list, vs, pol, st] = await Promise.all([
    apiRequest<any[]>('/api/v1/admin/models'),
    apiRequest<any>('/api/v1/admin/vector-stores'),
    apiRequest<any[]>('/api/v1/admin/model-governance/policies').catch(() => []),
    apiRequest<any>('/api/v1/admin/model-governance/status').catch(() => ({}))
  ])
  models.value = (list || []).map(m => ({ ...m, newApiKey: '', testMsg: '', testOk: true }))
  vectorInfo.value = vs || {}
  policies.value = pol || []
  govStatus.value = st || {}
}

async function save(m: any) {
  await apiRequest(`/api/v1/admin/models/${m.modelType}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enabled: m.enabled,
      provider: m.provider || 'custom',
      baseUrl: m.baseUrl,
      modelName: m.modelName,
      apiKey: m.newApiKey,
      extraConfig: m.extraConfig || {}
    })
  })
  ElMessage.success(`${m.modelType} 已保存并生效`)
  load()
}

async function test(m: any) {
  m.testMsg = '测试中...'
  try {
    const testType = m.modelType === 'LLM_FALLBACK' ? 'LLM' : m.modelType
    const res = await apiRequest<any>('/api/v1/admin/models/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelType: testType, baseUrl: m.baseUrl, modelName: m.modelName, apiKey: m.newApiKey })
    })
    m.testOk = true
    m.testMsg = `✅ ${res.detail} (${res.latencyMs}ms)`
  } catch (e: any) {
    m.testOk = false
    m.testMsg = `❌ ${e.message}`
  }
}

function openPolicyDialog(row?: any) {
  if (row) {
    policyEditing.value = true
    policyForm.value = { ...row }
  } else {
    policyEditing.value = false
    policyForm.value = { subjectKey: 'user:', qpsLimit: 10, dailyTokenLimit: 500000, enabled: true, description: '' }
  }
  policyVisible.value = true
}

async function savePolicy() {
  await apiRequest('/api/v1/admin/model-governance/policies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(policyForm.value)
  })
  policyVisible.value = false
  ElMessage.success('配额策略已保存')
  load()
}

async function deletePolicy(subjectKey: string) {
  await apiRequest(`/api/v1/admin/model-governance/policies/${encodeURIComponent(subjectKey)}`, { method: 'DELETE' })
  ElMessage.success('策略已删除')
  load()
}

onMounted(load)
</script>
