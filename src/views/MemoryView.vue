<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">跨会话长期记忆 (Memory)</h2>
        <p class="page-subtitle">问答时自动抽取并召回用户画像、输出偏好与确认事实</p>
      </div>
    </div>
    <el-row :gutter="16">
      <el-col :span="9">
        <el-card shadow="never">
          <template #header><strong>新增长期记忆</strong></template>
          <el-form label-position="top" size="small">
            <el-form-item label="分类">
              <el-select v-model="form.category" style="width:100%">
                <el-option value="PREFERENCE" label="PREFERENCE（输出偏好）" />
                <el-option value="PROFILE" label="PROFILE（身份画像）" />
                <el-option value="FACT" label="FACT（业务事实）" />
                <el-option value="TASK" label="TASK（长期任务）" />
              </el-select>
            </el-form-item>
            <el-form-item label="记忆内容"><el-input v-model="form.content" type="textarea" :rows="4" /></el-form-item>
            <el-button type="primary" @click="add">保存</el-button>
          </el-form>
        </el-card>
      </el-col>
      <el-col :span="15">
        <el-card shadow="never">
          <template #header><strong>记忆列表 ({{ list.length }})</strong></template>
          <el-table :data="list" stripe size="small">
            <el-table-column prop="category" label="分类" width="120" />
            <el-table-column prop="content" label="记忆内容" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag :type="row.confirmed ? 'success' : 'warning'" size="small">{{ row.confirmed ? '已确认' : '待确认' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="130">
              <template #default="{ row }">
                <el-button v-if="!row.confirmed" link type="primary" size="small" @click="confirm(row.id)">确认</el-button>
                <el-button link type="danger" size="small" @click="del(row.id)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { apiRequest } from '@/api/client'

const list = ref<any[]>([])
const form = ref({ category: 'PREFERENCE', content: '' })

async function load() { list.value = await apiRequest<any[]>('/api/v1/memories') }
async function add() {
  if (!form.value.content.trim()) return
  await apiRequest('/api/v1/memories', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...form.value, confirmed: true })
  })
  form.value.content = ''
  ElMessage.success('记忆已保存')
  load()
}
async function confirm(id: string) {
  await apiRequest(`/api/v1/memories/${id}/confirm?confirmed=true`, { method: 'PATCH' })
  load()
}
async function del(id: string) {
  await apiRequest(`/api/v1/memories/${id}`, { method: 'DELETE' })
  load()
}
onMounted(load)
</script>
