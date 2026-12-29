<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">可插拔技能市场（Skills）</h2>
        <p class="page-subtitle">内置高频企业知识库场景技能与自定义技能模板，可在智能问答 / ReAct Agent 中按需挂载执行</p>
      </div>
      <div style="display:flex;gap:8px">
        <el-button type="primary" @click="openNew">+ 新建自定义技能</el-button>
        <el-button @click="load">刷新</el-button>
      </div>
    </div>

    <el-row :gutter="14">
      <el-col :span="8" v-for="s in skills" :key="s.id" style="margin-bottom:14px">
        <el-card shadow="never" style="height:100%">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:24px">{{ s.icon || '🧩' }}</span>
              <div>
                <div style="font-weight:700;font-size:15px">{{ s.name }}</div>
                <div style="display:flex;gap:4px;margin-top:2px">
                  <el-tag size="small" type="info">{{ s.category }}</el-tag>
                  <el-tag v-if="s.builtin" size="small" type="success">内置</el-tag>
                </div>
              </div>
            </div>
            <el-switch :model-value="s.enabled" @change="(v: any) => toggle(s, Boolean(v))" />
          </div>

          <p style="font-size:13px;color:#475569;min-height:42px;margin:8px 0">{{ s.description }}</p>

          <div v-if="s.triggerKeywords" style="font-size:11px;color:#64748b;margin-bottom:10px">
            适用场景：{{ s.triggerKeywords }}
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid #f1f5f9">
            <el-button size="small" type="primary" :disabled="!s.enabled" @click="useInChat(s)">在对话中挂载使用</el-button>
            <div>
              <el-button link size="small" @click="editSkill(s)">编辑</el-button>
              <el-button v-if="!s.builtin" link size="small" type="danger" @click="removeSkill(s.id)">删除</el-button>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑技能' : '新建自定义技能'" width="620px">
      <el-form label-position="top" size="small">
        <el-row :gutter="10">
          <el-col :span="10"><el-form-item label="技能名称"><el-input v-model="form.name" placeholder="如：医疗器械合规评审助手" /></el-form-item></el-col>
          <el-col :span="8"><el-form-item label="分类"><el-input v-model="form.category" placeholder="研发工程 / 合规审计" /></el-form-item></el-col>
          <el-col :span="6"><el-form-item label="图标"><el-input v-model="form.icon" placeholder="🧩" /></el-form-item></el-col>
        </el-row>
        <el-form-item label="简要说明"><el-input v-model="form.description" /></el-form-item>
        <el-form-item label="场景指令（System Prompt，挂载时注入模型）">
          <el-input v-model="form.systemPrompt" type="textarea" :rows="4" />
        </el-form-item>
        <el-form-item label="推荐输出模板（Markdown 结构，可选）">
          <el-input v-model="form.outputTemplate" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="触发关键词标签（逗号分隔）"><el-input v-model="form.triggerKeywords" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="save">保存技能</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { apiRequest } from '@/api/client'

const router = useRouter()
const skills = ref<any[]>([])
const dialogVisible = ref(false)
const form = ref<any>({ id: '', name: '', category: '自定义', icon: '🧩', description: '', systemPrompt: '', outputTemplate: '', triggerKeywords: '', enabled: true })

async function load() {
  skills.value = await apiRequest<any[]>('/api/v1/skills')
}

function openNew() {
  form.value = { id: '', name: '', category: '自定义', icon: '🧩', description: '', systemPrompt: '', outputTemplate: '', triggerKeywords: '', enabled: true }
  dialogVisible.value = true
}

function editSkill(s: any) {
  form.value = { ...s }
  dialogVisible.value = true
}

async function save() {
  await apiRequest('/api/v1/skills', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(form.value)
  })
  dialogVisible.value = false
  ElMessage.success('技能已保存')
  load()
}

async function toggle(s: any, enabled: boolean) {
  await apiRequest(`/api/v1/skills/${s.id}/toggle`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled })
  })
  s.enabled = enabled
}

async function removeSkill(id: string) {
  await apiRequest(`/api/v1/skills/${id}`, { method: 'DELETE' })
  ElMessage.success('技能已删除')
  load()
}

function useInChat(s: any) {
  router.push({ path: '/chat', query: { skillId: s.id } })
}

onMounted(load)
</script>
