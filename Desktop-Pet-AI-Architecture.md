# Desktop Pet AI — 系统架构设计（v2.0）

> 以轻量灵动的桌面宠物为交互入口，结合多云端预设 + 本地 Ollama 智能故障转移路由的桌面 AI 助手。

## 1. 整体分层架构

```text
┌───────────────────────────────────────────────────────────────────┐
│                         Electron 主进程 (electron/)                │
│  ┌─────────────────────────┐  ┌─────────────────────────────────┐ │
│  │ 双窗口管理器 (windows/)   │  │ 系统交互层                       │ │
│  │ • petWindow: 透明悬浮穿透 │  │ • clipboard: 监听/免打扰/噪点过滤 │ │
│  │   多屏记忆 + 全局视线采样 │  │ • shortcut: 全局双热键            │ │
│  │ • hubWindow: 独立控制台   │  │ • tray: 动态状态同步托盘          │ │
│  └─────────────────────────┘  └─────────────────────────────────┘ │
│  ┌───────────────────────────────────────────────────────────────┐│
│  │                    AI 核心引擎与安全存储层                      ││
│  │ • store.ts + crypto.ts: v2 Schema 迁移 + safeStorage DPAPI 加密││
│  │ • ai/router.ts: 长度分流 + 主备候选链规划 (Primary -> Fallback) ││
│  │ • ai/service.ts: 会话取消控制 + 首包前无感故障回退 + 耗时度量    ││
│  │ • ai/sse.ts: 首字节/空闲超时保护 + 尾部缓冲冲洗 + 思考流过滤     ││
│  │ • ai/prompt.ts: 内置 4 动作 + 自定义动作工坊 + 多轮追问上下文    ││
│  └───────────────────────────────────────────────────────────────┘│
└─────────────────────────────────┬─────────────────────────────────┘
                                  │ ContextBridge 强类型沙箱 IPC (shared/api.ts)
┌─────────────────────────────────┴─────────────────────────────────┐
│                       共用纯逻辑层 (shared/)                       │
│  • types.ts / api.ts: 端到端严格类型契约                           │
│  • language.ts: 中外文比例计算、双向互译目标决议、代码片段特征检测  │
│  • markdown.ts: 纯函数级零 XSS Markdown AST 解析器                 │
└─────────────────────────────────┬─────────────────────────────────┘
                                  │
        ┌─────────────────────────┴─────────────────────────┐
        ▼ (?view=pet)                                       ▼ (?view=hub)
┌───────────────────────────────┐           ┌───────────────────────────────┐
│      桌宠悬浮渲染视图 (src/)    │           │      独立控制台视图 (Hub.tsx)  │
│ • Pet.tsx: 星灵猫 / 糯米团矢量  │           │ • 模型与路由：多预设与深度探活 │
│   实时视线追踪 + PNG 序列帧播放 │           │ • 动作与工坊：Prompt 与新动作  │
│ • ActionMenu: 智能推荐+倒计时条 │           │ • 历史记录：全文检索与投送气泡 │
│ • ResultBubble: 钉住/重试/追问  │           │ • 桌宠与偏好：皮肤/互译/日志   │
└───────────────────────────────┘           └───────────────────────────────┘
```

## 2. 目录结构

```text
desktop-pet-ai/
├── electron/                  # Electron 主进程与预加载层
│   ├── main.ts                # 应用生命周期入口与跨窗口广播装配
│   ├── ipc.ts                 # IPC 入参校验与路由分发
│   ├── preload.ts             # 沙箱安全桥接 (window.pet)
│   ├── store.ts               # 配置持久化、v0.1->v2 自动迁移、多预设隔离
│   ├── crypto.ts              # safeStorage (DPAPI) 密钥加解密与脱敏掩码
│   ├── clipboard.ts           # 剪贴板轮询、自写抑制、免打扰与最小字数过滤
│   ├── shortcut.ts            # Ctrl+Shift+Space / Ctrl+Alt+Space 热键
│   ├── sprite.ts              # pets/original/ PNG 序列帧探测与 Base64 装载
│   ├── tray.ts                # 动态状态同步系统托盘
│   ├── logger.ts              # 环形内存缓冲 + 临时文件双路日志
│   ├── windows/
│   │   ├── petWindow.ts       # 透明桌宠悬浮窗、多屏坐标钳制与光标视线采样
│   │   └── hubWindow.ts       # 独立控制台窗口管理
│   └── ai/
│       ├── index.ts           # Provider 工厂
│       ├── types.ts           # AI 流式与接口定义
│       ├── ollama.ts          # 本地 Ollama 适配
│       ├── openai-compat.ts   # 云端多预设 OpenAI 兼容适配
│       ├── probe.ts           # 连通性与延迟 (ms) 探活
│       ├── prompt.ts          # 模板渲染、双向翻译语种绑定与多轮消息拼装
│       ├── router.ts          # 主备双通道智能路由规划
│       ├── sse.ts             # 带超时控制与尾部冲洗的 SSE 解析生成器
│       └── service.ts         # 请求并发控制、无感故障回退与历史记录落盘
├── shared/                    # 主进程与渲染进程共享模块
│   ├── types.ts               # 核心领域类型
│   ├── api.ts                 # PetApi 接口契约
│   ├── language.ts            # 语种/代码片段识别与动作推荐算法
│   └── markdown.ts            # 安全 Markdown 块级与行内 AST 解析器
├── src/                       # React 19 渲染层
│   ├── App.tsx                # ?view=pet 与 ?view=hub 双视图路由入口
│   ├── styles.css             # 完整设计系统与关键帧动画
│   ├── hooks/
│   │   ├── useClickThrough.ts # rAF + MutationObserver 动态点击穿透
│   │   └── usePetSession.ts   # 桌宠状态机与多轮对话会话管理
│   └── components/
│       ├── Pet.tsx            # 多皮肤矢量/序列帧角色与悬停快捷栏
│       ├── ActionMenu.tsx     # 智能推荐标签与悬停暂停倒计时菜单
│       ├── ResultBubble.tsx   # Markdown 展示、钉住、重试与连续追问气泡
│       ├── MarkdownView.tsx   # AST 安全渲染与代码块一键复制组件
│       └── Hub.tsx            # 四分页独立控制台界面
├── prompts/                   # 内置默认 Prompt 模板
│   ├── translate.json         # 智能双向翻译
│   ├── summarize.json         # 多风格总结
│   ├── explain.json           # 代码/报错/概念解释
│   └── polish.json            # 文本润色优化
└── tests/                     # Vitest 自动化单元测试套件
```

## 3. 关键工程设计决策

1. **透明窗口点击穿透防死锁**：在 `requestAnimationFrame` 节流的 `mousemove` 检测之外叠加 `MutationObserver`，确保菜单自动收起或关闭气泡时即便鼠标静止也能立即释放点击穿透。
2. **首包前无感故障转移（Pre-Token Failover）**：`AIService` 按 `planProviderChain` 顺序尝试候选通道；仅当主通道在输出首个正文 Token 前失败（如本地 Ollama 未启动或未拉取对应模型）时自动无缝切换至备用通道，既保障高可用又避免流式输出半途拼接错乱。
3. **本机密钥零明文落盘**：通过 `safeStorage` 调用操作系统级凭据保护（Windows DPAPI），渲染进程仅接收布尔状态与脱敏掩码（如 `sk-1••••cdef`），杜绝密钥通过普通配置文件泄露。
4. **零 XSS 风险 Markdown 渲染**：不依赖 `dangerouslySetInnerHTML`，由 `shared/markdown.ts` 将流式文本解析为强类型 AST 并交由 React 虚拟 DOM 渲染，天然免疫剪贴板或模型返回中的恶意 HTML 注入。
