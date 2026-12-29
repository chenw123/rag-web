# rag-web（WeKnora 风格 Vue 3 + TypeScript + Element Plus 前端）

为 `D:\workspace\rag-service` 打造的独立产品级前端，完整对接后端 10 大核心功能模块：

1. **智能问答台（`/chat`）**：左侧持久化历史会话（Fork / Rewind / Compact / 导出 MD）+ 中间三模式流式对话（普通 RAG / ReAct Agent / 多 Agent 并行协作 + 运行中 Steer 追加指令 + 临时附件 + 语音输入）+ 右侧常驻原文高亮定位面板；
2. **知识库与文档管理（`/knowledge`）**：批量上传（含 `.docx/.pdf/.xlsx/.pptx/.md/.png/.jpg` AI OCR）、网页 URL 抓取、目录与多标签筛选、实时解析进度条、失败重试；
3. **语义切块调优与修订（`/chunking`）**：实时预览章节路径与父子块、Doc2Query 开关、单文档/全库重切、单块修订历史抽屉与回滚；
4. **Wiki 与知识图谱（`/wiki`）**：左侧 Wiki 目录阅读器 + `[[双链]]` 跳转 + **ECharts 力导向可拖拽缩放知识图谱**；
5. **FAQ 标准问答库（`/faq`）**；
6. **图片库与以图搜图（`/images`）**；
7. **跨会话长期记忆（`/memory`）**；
8. **MCP / 业务工具 / HITL 审批 / 定时自动化（`/agent-ops`）**；
9. **五大模型配置与向量库状态（`/models`）**；
10. **4 级 RBAC 共享空间 / 细粒度 API Key / AOP 审计日志 / 问答与 Token 复盘（`/governance`）**。

---

## 启动方式

### 方式 1：本地安装 Node.js 20+ 开发启动（推荐）
1. 确保后端 `rag-service` 已运行在 `http://127.0.0.1:8090`；
2. 安装 Node.js 20 LTS（https://nodejs.org）后执行：
```powershell
cd D:\workspace\rag-web
npm install --registry=https://registry.npmmirror.com
npm run dev
```
3. 浏览器打开 **`http://localhost:5173`**（已自动代理 `/api` 和 `/mcp` 到 `8090`）。

### 方式 2：打包嵌入 Spring Boot（生产单 JAR，无需 Node.js）
```powershell
cd D:\workspace\rag-web
npm run build
# 将 dist/ 内容复制到 D:\workspace\rag-service\src\main\resources\static\ 即可随 Java 服务一起运行
```

### 方式 3：本机不装 Node.js，直接用 Docker 构建运行
```powershell
cd D:\workspace\rag-web
docker build -t rag-web .
docker run -d -p 3000:80 --name rag-web rag-web
```
浏览器打开 **`http://localhost:3000`** 即可访问。
