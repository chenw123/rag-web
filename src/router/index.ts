import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/chat' },
    { path: '/chat', name: 'Chat', component: () => import('@/views/ChatView.vue'), meta: { title: '智能问答' } },
    { path: '/knowledge', name: 'Knowledge', component: () => import('@/views/KnowledgeView.vue'), meta: { title: '知识库与文档' } },
    { path: '/datasources', name: 'Datasources', component: () => import('@/views/DatasourceView.vue'), meta: { title: '外部数据源同步' } },
    { path: '/chunking', name: 'Chunking', component: () => import('@/views/ChunkingView.vue'), meta: { title: '切块调优' } },
    { path: '/wiki', name: 'Wiki', component: () => import('@/views/WikiGraphView.vue'), meta: { title: 'Wiki 与知识图谱' } },
    { path: '/faq', name: 'Faq', component: () => import('@/views/FaqView.vue'), meta: { title: 'FAQ 问答库' } },
    { path: '/images', name: 'Images', component: () => import('@/views/ImageGalleryView.vue'), meta: { title: '图片库 / 以图搜图' } },
    { path: '/memory', name: 'Memory', component: () => import('@/views/MemoryView.vue'), meta: { title: '长期记忆' } },
    { path: '/evaluation', name: 'Evaluation', component: () => import('@/views/EvaluationView.vue'), meta: { title: 'RAG 自动化评测' } },
    { path: '/skills', name: 'Skills', component: () => import('@/views/SkillsView.vue'), meta: { title: '技能市场 (Skills)' } },
    { path: '/agent-ops', name: 'AgentOps', component: () => import('@/views/AgentOpsView.vue'), meta: { title: 'MCP / 工具 / 审批 / 自动化' } },
    { path: '/models', name: 'Models', component: () => import('@/views/ModelsView.vue'), meta: { title: '模型与向量库设置' } },
    { path: '/governance', name: 'Governance', component: () => import('@/views/GovernanceView.vue'), meta: { title: '空间 RBAC / API Key / 审计与复盘' } }
  ]
})

export default router
