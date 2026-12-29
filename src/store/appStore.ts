import { reactive } from 'vue'

/**
 * 全局应用状态（当前选中知识库、服务密钥、管理员身份、模型就绪状态）
 */
export const appStore = reactive({
  kbId: localStorage.getItem('rag_kb_id') || 'default-kb',
  kbs: [] as Array<{ id: string; name: string; description?: string }>,
  serviceKey: localStorage.getItem('rag_service_key') || 'change-me-internal-secret',
  userId: localStorage.getItem('rag_user_id') || 'local-admin',
  userRole: 'ADMIN',
  modelWarning: false,

  setKbId(id: string) {
    this.kbId = id
    localStorage.setItem('rag_kb_id', id)
  },

  setServiceKey(key: string) {
    this.serviceKey = key
    localStorage.setItem('rag_service_key', key)
  }
})
