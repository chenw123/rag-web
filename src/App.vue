<template>
  <el-container class="app-shell">
    <!-- 左侧 WeKnora 风格深海军蓝侧边栏 -->
    <el-aside width="228px" class="sidebar">
      <div class="brand" @click="$router.push('/chat')">
        <span class="brand-dot"></span>
        <div>
          <div class="brand-title">RAG Studio</div>
          <div class="brand-sub">Enterprise Knowledge & Agent</div>
        </div>
      </div>

      <el-menu
        :default-active="$route.path"
        router
        background-color="#101f38"
        text-color="#cbd5e1"
        active-text-color="#ffffff"
        class="side-menu"
      >
        <div class="menu-group">核心工作台</div>
        <el-menu-item index="/chat"><el-icon><ChatDotRound /></el-icon><span>智能问答</span></el-menu-item>
        <el-menu-item index="/knowledge"><el-icon><FolderOpened /></el-icon><span>知识库与文档</span></el-menu-item>
        <el-menu-item index="/datasources"><el-icon><Connection /></el-icon><span>外部数据源同步</span></el-menu-item>
        <el-menu-item index="/chunking"><el-icon><Scissor /></el-icon><span>切块调优与修订</span></el-menu-item>
        <el-menu-item index="/wiki"><el-icon><Share /></el-icon><span>Wiki 与知识图谱</span></el-menu-item>

        <div class="menu-group">知识资产与记忆</div>
        <el-menu-item index="/faq"><el-icon><QuestionFilled /></el-icon><span>FAQ 标准问答库</span></el-menu-item>
        <el-menu-item index="/images"><el-icon><Picture /></el-icon><span>图片库 / 以图搜图</span></el-menu-item>
        <el-menu-item index="/memory"><el-icon><Memo /></el-icon><span>跨会话长期记忆</span></el-menu-item>

        <div class="menu-group">智能体与平台治理</div>
        <el-menu-item index="/evaluation"><el-icon><DataAnalysis /></el-icon><span>RAG 自动化评测</span></el-menu-item>
        <el-menu-item index="/skills"><el-icon><Grid /></el-icon><span>技能市场 (Skills)</span></el-menu-item>
        <el-menu-item index="/agent-ops"><el-icon><Cpu /></el-icon><span>MCP / 工具 / 自动化</span></el-menu-item>
        <el-menu-item index="/models"><el-icon><Setting /></el-icon><span>模型与引擎配置</span></el-menu-item>
        <el-menu-item index="/governance"><el-icon><Lock /></el-icon><span>空间治理 / 审计复盘</span></el-menu-item>
      </el-menu>
    </el-aside>

    <el-container direction="vertical">
      <!-- 顶部全局工具栏 -->
      <el-header class="topbar" height="56px">
        <div class="topbar-left">
          <span class="route-title">{{ $route.meta.title || 'RAG Studio' }}</span>
          <el-select
            v-model="appStore.kbId"
            size="small"
            style="width: 210px"
            placeholder="选择知识库"
            @change="(v: string) => appStore.setKbId(v)"
          >
            <el-option v-for="kb in appStore.kbs" :key="kb.id" :label="`${kb.name} (${kb.id})`" :value="kb.id" />
          </el-select>
        </div>

        <div class="topbar-right">
          <el-tag v-if="appStore.modelWarning" type="warning" effect="dark" style="cursor:pointer" @click="$router.push('/models')">
            模型 Key 未配置，点击前往设置 →
          </el-tag>
          <el-input
            v-model="appStore.serviceKey"
            size="small"
            type="password"
            show-password
            placeholder="X-Service-Key"
            style="width: 190px"
            @change="(v: string) => appStore.setServiceKey(v)"
          />
          <el-button size="small" @click="bootstrap">刷新状态</el-button>
        </div>
      </el-header>

      <el-main class="main-area">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { appStore } from '@/store/appStore'
import { apiRequest } from '@/api/client'

async function bootstrap() {
  try {
    const kbs = await apiRequest<any[]>('/api/v1/admin/kbs')
    appStore.kbs = kbs || []
    if (kbs.length && !kbs.some(k => k.id === appStore.kbId)) {
      appStore.setKbId(kbs[0].id)
    }
    const models = await apiRequest<any[]>('/api/v1/admin/models')
    const llm = models.find(m => m.modelType === 'LLM')
    const emb = models.find(m => m.modelType === 'EMBEDDING')
    const isOk = (m: any) => m && (m.hasApiKey || (m.baseUrl || '').includes('127.0.0.1') || (m.baseUrl || '').includes('localhost'))
    appStore.modelWarning = !isOk(llm) || !isOk(emb)
  } catch {
    // 连接尚未就绪时静默忽略
  }
}

onMounted(bootstrap)
</script>

<style scoped>
.app-shell {
  height: 100vh;
  overflow: hidden;
}
.sidebar {
  background: var(--wk-sidebar-bg);
  display: flex;
  flex-direction: column;
  border-right: 1px solid #1e293b;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 16px;
  cursor: pointer;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.brand-dot {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background: var(--wk-gold);
  box-shadow: 0 0 10px rgba(184, 134, 59, 0.7);
}
.brand-title {
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.3px;
}
.brand-sub {
  color: #94a3b8;
  font-size: 11px;
}
.menu-group {
  padding: 14px 18px 6px;
  font-size: 11px;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.6px;
}
.side-menu {
  border-right: none;
  flex: 1;
  overflow-y: auto;
}
.topbar {
  background: #fff;
  border-bottom: 1px solid var(--wk-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
}
.topbar-left, .topbar-right {
  display: flex;
  align-items: center;
  gap: 12px;
}
.route-title {
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
}
.main-area {
  padding: 18px 22px;
  overflow-y: auto;
  background: var(--wk-bg);
}
</style>
