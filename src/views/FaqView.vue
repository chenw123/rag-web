<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">FAQ 标准问答库</h2>
        <p class="page-subtitle">高频标准问题优先高置信度秒回，杜绝长文档检索漂移</p>
      </div>
    </div>
    <el-row :gutter="16">
      <el-col :span="9">
        <el-card shadow="never">
          <template #header><strong>新增标准 FAQ</strong></template>
          <el-form label-position="top" size="small">
            <el-form-item label="标准问题"><el-input v-model="form.question" placeholder="例如：数据库每日几点全量备份？" /></el-form-item>
            <el-form-item label="标准答案"><el-input v-model="form.answer" type="textarea" :rows="5" /></el-form-item>
            <el-form-item label="标签（逗号分隔）"><el-input v-model="form.tags" placeholder="运维,高频" /></el-form-item>
            <el-button type="primary" @click="createFaq">保存并向量化</el-button>
          </el-form>
        </el-card>
      </el-col>
      <el-col :span="15">
        <el-card shadow="never">
          <template #header>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>FAQ 列表 ({{ list.length }})</strong>
              <div style="display:flex;gap:8px">
                <el-input v-model="kw" size="small" placeholder="搜索 FAQ..." style="width:180px" @keyup.enter="load" />
                <el-button size="small" @click="load">查询</el-button>
              </div>
            </div>
          </template>
          <el-table :data="list" stripe size="small">
            <el-table-column prop="question" label="标准问题" min-width="180" />
            <el-table-column prop="answer" label="标准答案" min-width="240" show-overflow-tooltip />
            <el-table-column prop="hitCount" label="命中次数" width="90" />
            <el-table-column label="操作" width="80">
              <template #default="{ row }">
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
import { ref, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

const list = ref<any[]>([])
const kw = ref('')
const form = ref({ question: '', answer: '', tags: '' })

async function load() {
  const url = `/api/v1/admin/kbs/${appStore.kbId}/faqs` + (kw.value ? `?keyword=${encodeURIComponent(kw.value)}` : '')
  list.value = await apiRequest<any[]>(url)
}

async function createFaq() {
  if (!form.value.question.trim() || !form.value.answer.trim()) return ElMessage.warning('请填写问题与答案')
  await apiRequest(`/api/v1/admin/kbs/${appStore.kbId}/faqs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: form.value.question.trim(),
      answer: form.value.answer.trim(),
      tags: form.value.tags.split(/[,，]/).map(s => s.trim()).filter(Boolean)
    })
  })
  form.value = { question: '', answer: '', tags: '' }
  ElMessage.success('FAQ 已入库')
  load()
}

async function del(id: string) {
  await apiRequest(`/api/v1/admin/faqs/${id}`, { method: 'DELETE' })
  load()
}

watch(() => appStore.kbId, load)
onMounted(load)
</script>
