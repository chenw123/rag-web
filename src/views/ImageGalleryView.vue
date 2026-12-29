<template>
  <div>
    <div class="page-header">
      <div>
        <h2 class="page-title">文档图片库与以图搜图 (VLM)</h2>
        <p class="page-subtitle">自动抽取 Word/PDF 中的架构图与流程图，支持 VLM 语义检索与以图搜图</p>
      </div>
    </div>
    <el-card shadow="never" style="margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;align-items:center">
        <div style="display:flex;gap:8px">
          <el-input v-model="kw" size="small" placeholder="按图片描述或文档名搜索..." style="width:220px" @keyup.enter="load" />
          <el-button size="small" @click="load">筛选图片库</el-button>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <input ref="imgRef" type="file" accept="image/*" />
          <el-button size="small" type="primary" :loading="searching" @click="searchByImage">以图搜图</el-button>
        </div>
      </div>
      <div v-if="queryCaption" style="margin-top:8px;font-size:12.5px;color:#1d4ed8">查询图语义理解：{{ queryCaption }}</div>
    </el-card>

    <el-row :gutter="14">
      <el-col :span="6" v-for="img in items" :key="img.id" style="margin-bottom:14px">
        <el-card shadow="hover" body-style="padding:12px">
          <div style="font-weight:600;font-size:13px">{{ img.docTitle }} <span v-if="img.pageNumber">· P{{ img.pageNumber }}</span></div>
          <div style="font-size:11px;color:#64748b;margin:4px 0 8px">{{ img.fileName }} · 分数 {{ img.score }}</div>
          <div style="font-size:12px;color:#334155;background:#f8fafc;padding:8px;border-radius:6px;max-height:110px;overflow-y:auto">
            {{ img.caption || '（未开启 VLM 描述）' }}
          </div>
        </el-card>
      </el-col>
    </el-row>
    <el-empty v-if="!items.length" description="暂无文档图片" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { appStore } from '@/store/appStore'
import { apiRequest, buildHeaders } from '@/api/client'

const items = ref<any[]>([])
const kw = ref('')
const queryCaption = ref('')
const searching = ref(false)
const imgRef = ref<HTMLInputElement | null>(null)

async function load() {
  queryCaption.value = ''
  const url = `/api/v1/admin/kbs/${appStore.kbId}/images` + (kw.value ? `?keyword=${encodeURIComponent(kw.value)}` : '')
  items.value = await apiRequest<any[]>(url)
}

async function searchByImage() {
  const file = imgRef.value?.files?.[0]
  if (!file) return ElMessage.warning('请先选择一张图片')
  searching.value = true
  try {
    const fd = new FormData()
    fd.append('file', file)
    const resp = await fetch(`/api/v1/admin/kbs/${appStore.kbId}/images/search`, { method: 'POST', headers: buildHeaders(), body: fd })
    const json = await resp.json()
    if (json.code !== 200) throw new Error(json.message)
    queryCaption.value = json.data.queryCaption
    items.value = json.data.items || []
  } catch (e: any) {
    ElMessage.error(e.message)
  } finally { searching.value = false }
}

watch(() => appStore.kbId, load)
onMounted(load)
</script>
