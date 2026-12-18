---
digest_commit: 4d72dd9
project: poker
---

# Poker Master Suite (`poker`) 项目路由摘要

## 1. 系统心智模型与主链路

- **应用外壳与路由主链路**：纯前端、零后端、插件化多玩法棋牌训练大厅（React 19 + TypeScript 5.7 + Tailwind CSS v4 + Zustand + Vite 7 + PWA）。入口 `src/App.tsx` 监听 Hash 路由（`#/` 大厅、`#/game/<id>` 玩法模块），通过 `src/games/registry.ts` 查找并懒加载对应玩法组件；全局包裹在 `StageProvider`（虚拟舞台缩放/横屏旋转坐标上下文）中，并统一挂载 `BankruptcyAidModal`、`LandscapeHintOverlay` 及可选 `?debug=layout` 调试层。
- **跨玩法共享基础设施（`src/shared/`）**：零玩法耦合层，提供全局玩家档案/金币/段位/成就/音效开关（`playerStore.ts` + `localStorage`）、SVG 扑克牌渲染（`PlayingCard.tsx`）、Web Audio 合成音效与 Web Speech 语音（`soundEngine.ts` / `speechEngine.ts`）、Canvas 粒子特效（`TableEffects.tsx`）、通用复盘时间轴（`ReplayTimeline.tsx`）、虚拟舞台与触控坐标逆映射（`shared/stage/`）、抗竞态/超时降级 Web Worker 客户端工厂（`resilientWorker.ts`）。
- **斗地主主链路（`src/games/doudizhu/`）**：
  - 视图状态机：`DoudizhuGame.tsx` 根据 `useDoudizhuGameStore.screen` 切换 `hub` / `table` / `puzzles` / `replay`；进入 `table` 时异步预热 DouZero FP16 模型（`warmupDoudizhuNeuralAI`）。
  - 对局状态流转：`BIDDING`（叫/抢地主、明牌 ×4）→ `DOUBLING`（1×/2×/4×）→ `PLAYING`（出牌/不要、地主首手明牌 ×2、盲记抽测、托管）→ `FINISHED`（春天/反春与三家零和结算，保存最近 10 局牌谱至 `doudizhuProfileStore`）。
  - AI 与教练双 Worker 链路：`aiClient.ts` 维护两条隔离 Worker——`ai.worker.ts` 负责加载 `public/models/douzero/*.df16` 并执行 `CHOOSE_MOVE` / `DECIDE_BID` / `DECIDE_DOUBLE` / `ANALYZE_BLUNDERS`（DouZero 神经网络 + `neuralSearch` 多世界推演 + 残局完全信息 Alpha-Beta 算杀 + 未就绪时 PIMC/启发式降级）；`coach.worker.ts` 专职轻量实时 `COACH_ANALYZE` 与 `EVALUATE_WIN_RATE`，不加载大模型、不被 AI 回合阻塞。
- **德州扑克主链路（`src/games/texas-holdem/`）**：
  - 6-Max 无限注德州引擎（盲注轮转、最小加注/重开加注、`evaluator.ts` 7 牌评估、`sidePots.ts` 多边池拆分）。
  - AI 与 GTO 训练链路：5 风格可剥削 AI + `gtoRanges.ts` / `boardTexture.ts` / `rangeModel.ts` / `equity.ts` 蒙特卡洛胜率测算，同样运行于 `ai.worker.ts` / `coach.worker.ts`；支持 13×13 翻前范围矩阵、8 秒 Outs 盲测及四条街快照（`streetSnapshots`）EV 复盘分支重打。

---

## 2. 文件-符号路由索引表

> 注：标注「需 `@@ READ`」的模块在本次上下文截断区或仅通过导入可见，修改前请先批量 `@@ READ`。

### 根配置、PWA 与脚本

| 路径 | 核心职责 | 关键导出符号 | 上下游依赖 |
| :--- | :--- | :--- | :--- |
| `package.json` | 依赖声明与 `dev`/`build`/`lint`/`test` 脚本 | — | React 19、Zustand、Framer Motion、Vitest 3、Tailwind v4 |
| `vite.config.ts` | Vite 打包、React 去重、`zustand/react/shallow` 预打包、vendor 分包及构建期注入 SW 哈希（`swVersionPlugin`） | `default`（Vite/Vitest 配置） | `package.json`、`public/sw.js` |
| `docs/DESIGN_PRINCIPLES.md` | 9 条核心设计原则与冲突优先级（公平/正确、随时可操作、看得清点得准等） | 文档（变更记录自 2026-12-16） | 全局架构与交互取舍准则 |
| `public/sw.js` | PWA 离线缓存（导航 network-first、`/assets/` 与 `.df16` 独立分桶缓存） | Service Worker `install`/`activate`/`fetch` | `index.html`、`public/models/douzero/*.df16` |
| `scripts/convert-douzero-df16.mjs` | 将上游 DouZero ONNX(WP) 或 PyTorch `.ckpt`(ADP) 转为自定义 `.df16` FP16 权重并做精度自检 | CLI 脚本（`--variant=adp\|wp`） | 输出至 `public/models/douzero/*.df16` |
| `.github/workflows/deploy.yml` | GitHub Pages CI/CD：`npm ci` → `npm test` → `npm run build` → 部署 `./dist` | — | Node 22、`ubuntu-latest` |

### 顶层入口与玩法注册层

| 路径 | 核心职责 | 关键导出符号 | 上下游依赖 |
| :--- | :--- | :--- | :--- |
| `src/App.tsx` | Hash 路由分发、全局音效/大字模式同步、全局弹窗与调试层挂载 | `App`, `default` | `src/shared`、`src/games`、`src/pages/Lobby.tsx` |
| `src/pages/Lobby.tsx` | 棋牌大厅首页（VIP 资产、段位、成就墙、玩法卡片矩阵与快捷跳转） | `Lobby`（细节需 `@@ READ`） | `src/games/registry.ts`、`src/shared/store/playerStore.ts` |
| `src/games/types.ts` | 插件化玩法契约接口定义 | `GameModuleMeta`, `GameEntryProps`, `GameLaunchOptions` | 被所有玩法模块与 `registry.ts` 引用 |
| `src/games/registry.ts` | 玩法中心注册表与按 ID 查询 | `GAME_REGISTRY`, `getGameById` | 聚合 `doudizhu`、`texas-holdem` |
| `src/games/index.ts` | 玩法层统一出口 | 重导出 `registry.ts`、`types.ts` | 被 `src/App.tsx`、`Lobby.tsx` 引用 |

### 通用基础设施层（`src/shared/`）

| 路径 | 核心职责 | 关键导出符号 | 上下游依赖 |
| :--- | :--- | :--- | :--- |
| `src/shared/store/playerStore.ts` | 跨玩法金币/筹码、段位、成就、分玩法战绩、音效/语音/大字偏好持久化 | `usePlayerStore`, `getRankTier`（细节需 `@@ READ`） | Zustand `persist` (`localStorage`) |
| `src/shared/workers/resilientWorker.ts` | 抗竞态 Web Worker 客户端（`supersedingKey` 覆盖取消、超时降级、自动重建） | `createResilientWorkerClient`, `isWorkerCancelledError`, `WorkerRequestOptions` | 被斗地主与德州 `aiClient.ts` 复用 |
| `src/shared/stage/StageContext.tsx` | 虚拟舞台缩放比例、横屏旋转状态与安全区内边距上下文 | `StageProvider`, `useStage`（细节需 `@@ READ`） | `GameStageShell.tsx`、`coordinates.ts` |
| `src/shared/stage/GameStageShell.tsx` | 统一牌桌舞台外壳（主题背景、震屏、bleed 覆盖层） | `GameStageShell` | `StageContext.tsx` |
| `src/shared/stage/StagePortal.tsx` | 将弹窗/遮罩传送至舞台层容器内 | `StagePortal` | 被各玩法 Modal 引用 |
| `src/shared/stage/coordinates.ts` | 旋转/缩放舞台的客户端坐标逆映射与手牌条命中索引计算 | `clientToStagePoint`, `resolveCardStripIndex` | 被 `HandBar.tsx` 滑动连选调用 |
| `src/shared/cards/PlayingCard.tsx` | 通用 SVG 扑克牌渲染组件（大字模式、选中/拖拽/教练高亮） | `PlayingCard`, `STAGE_CARD_WIDTHS` | `shared/cards/types.ts` |
| `src/shared/audio/soundEngine.ts` | Web Audio API 零素材合成音效 | `soundEngine` | 被 `App.tsx`、牌桌组件与 Store 调用 |
| `src/shared/audio/speechEngine.ts` | Web Speech API 通用语音播报器 | `speechEngine` | 被 `App.tsx`、`doudizhuSpeech.ts` 调用 |
| `src/shared/effects/TableEffects.tsx` | 全屏 Canvas 粒子特效层（炸弹/王炸/顺子/春天/大奖） | `TableEffects`, `FxKind`, `TableFxEvent` | `StageContext.tsx`；被牌桌组件引用 |
| `src/shared/components/ReplayTimeline.tsx` | 通用复盘时间轴控制条（支持失误红点标记与自动播放） | `ReplayTimeline`, `TimelineMarker` | 被斗地主与德州复盘页复用 |
| `src/shared/utils/instantPress.ts` | 移动端/iOS 低延迟触控点击绑定工具 | `bindInstantPress` | 被斗地主 HUD 按钮与抽屉按钮引用 |
| `src/shared/hooks/keyboard.ts` | 判断焦点是否在输入控件内（桌面快捷键防误触） | `isTextInputFocused` | 被 `HeroActionBar.tsx` 等快捷键监听调用 |
| `src/shared/random.ts` | 安全洗牌工具（默认走 CSPRNG，支持注入确定性 `rng`） | `secureShuffle` | 被各玩法 `deck.ts` 调用 |

### 斗地主玩法模块（`src/games/doudizhu/`）

| 路径 | 核心职责 | 关键导出符号 | 上下游依赖 |
| :--- | :--- | :--- | :--- |
| `src/games/doudizhu/DoudizhuGame.tsx` | 玩法入口：处理 `launchOptions` 视图路由、进入牌桌预热模型、退出清理会话 | `DoudizhuGame` | `doudizhuGameStore.ts`、`engine/aiClient.ts` |
| `src/games/doudizhu/store/doudizhuGameStore.ts` | 斗地主对局状态机、AI 异步调度、托管、加倍/明牌气泡、切后台恢复（`recoverAfterResume`）、盲记抽测、残局与复盘重打 | `useDoudizhuGameStore`, `DoudizhuScreen`, `MatchMode`, `BlindQuizQuestion`, `BlindQuizFeedback` | `engine/*`、`doudizhuProfileStore.ts`、`playerStore.ts` |
| `src/games/doudizhu/store/doudizhuGameStore.test.ts` | 斗地主 Store 交互单测（首手明牌 ×2、托管取消/代打、切后台恢复、加倍气泡） | Vitest 用例 | `doudizhuGameStore.ts` |
| `src/games/doudizhu/store/doudizhuProfileStore.ts` | 斗地主偏好（难度、底分、排序、记牌模式）、残局通关与最近 10 局牌谱持久化 | `useDoudizhuProfileStore`, `CardCounterMode`, `SavedMatchRecord` | Zustand `persist` |
| `src/games/doudizhu/engine/types.ts` | 牌面、15 种牌型、阶段、出牌记录与结算类型 | `Card`, `Rank`, `Suit`, `Seat`, `GamePhase`, `HandType`, `HandPattern`, `GameState`, `RANK_LABELS` | 斗地主全引擎基础类型 |
| `src/games/doudizhu/engine/deck.ts` | 54 张牌创建、安全洗牌、发牌、点数/牌型排序与测试简写解析 | `createDeck`, `shuffleDeck`, `dealCards`, `sortCardsByRank`, `sortCardsByPattern`, `parseCards` | `shared/random.ts`、`types.ts` |
| `src/games/doudizhu/engine/rules.ts` | 15 种合法牌型识别、压制判定与合法跟牌枚举 | `analyzeHand`, `matchPatternToBeat`, `findBeatingPlays`（细节需 `@@ READ`） | `types.ts` |
| `src/games/doudizhu/engine/gameLoop.ts` | 纯函数状态推进（发牌、叫/抢、加倍、出牌、不要、公共倍数与结算） | `createInitialGameState`, `startNewMatch`, `applyBidAction`, `applyDoubleChoice`, `applyPlayCards`, `applyPassTurn`, `calculatePublicMultiplier`, `nextSeat` | `deck.ts`、`rules.ts` |
| `src/games/doudizhu/engine/decomposer.ts` | 记忆化最优手牌拆解器（计算 `effectiveTurns`、`controlValue`、`handValue`） | `decomposeHand`, `HandDecomposition` | 被 `ai.ts`、`coach.ts`、`evaluator.ts` 调用 |
| `src/games/doudizhu/engine/cardCounter.ts` | 外部剩余牌计数、炸弹/王炸威胁与绝对大牌（Boss Pattern）判定 | `computeExternalRemainingCounts`, `hasExternalRocket`, `getExternalBombRanks`, `isBossPattern`, `isEffectiveBossPattern`, `hasOpponentBombOrRocketThreat` | `types.ts` |
| `src/games/doudizhu/engine/determinizer.ts` | 零偷牌贝叶斯手牌采样（依据叫分/加倍/过牌历史推断权重 + 残局炸弹/王炸聚集） | `computeSeatRankWeights`, `sampleDeterminizedHands`, `applyLateGameBombBeliefClustering`, `sampleBeliefHands` | `cardCounter.ts`、`deck.ts` |
| `src/games/doudizhu/engine/douzeroModel.ts` | `.df16` 二进制权重解析（FP16 LUT 解码）与稀疏共享前缀前向推理（LSTM + 6 层 MLP） | `parseDouZeroModel`, `runDouZeroLSTM`, `evaluateDouZeroCandidates`, `douZeroQToWinProb`, `douZeroQToWinValue`, `normalizeDouZeroRankingQ` | `public/models/douzero/*.df16` |
| `src/games/doudizhu/engine/douzeroEncoder.ts` | 对齐 DouZero `env.py` 的状态编码（5×162 LSTM 序列 + 319/430 特征 + 54 维动作稀疏位） | `getDouZeroRole`, `cardsToArray54`, `cardsToActiveBits`, `encodeDouZeroState`, `encodeOpeningLandlordState` | `douzeroModel.ts`、`gameLoop.ts` |
| `src/games/doudizhu/engine/douzeroRegistry.ts` | 三角色 `.df16` 模型内存缓存、防并发拉取与预热管理 | `configureDouZeroBaseUrl`, `ensureDouZeroModel`, `warmupDouZeroModels`, `getLoadedDouZeroModel`, `isDouZeroReady`, `registerDouZeroModel` | `douzeroModel.ts` |
| `src/games/doudizhu/engine/ai.ts` | AI 决策总入口：叫分/加倍/出牌（DouZero 神经主链路 + `neuralSearch` + 完全信息 Alpha-Beta + PIMC 降级） | `chooseBestMove`, `decideBidAction`, `decideDoubleChoice`, `generateCandidateMoves` | `douzero*`、`neuralSearch.ts`、`endgameSolver.ts`、`pimc.ts`、`evaluator.ts` |
| `src/games/doudizhu/engine/neuralSearch.ts` | Master/Intermediate 神经多世界搜索增强 | `runMasterNeuralSearch`（细节需 `@@ READ`） | `determinizer.ts`、`fastEngine.ts`、`douzero*` |
| `src/games/doudizhu/engine/endgameSolver.ts` | 紧致 `FastState` + 64 位 Zobrist 置换表 Alpha-Beta 残局算杀求解器 | `solveEndgameFast`, `solveEndgameAlphaBeta` | `fastEngine.ts`、`valueModel.ts` |
| `src/games/doudizhu/engine/fastEngine.ts` | 高性能原地撤销（in-place undo）紧凑对局引擎与哈希 | `createFastState`, `generateFastMoves`, `applyFastMove`, `undoFastMove`, `computeFastHash`, `PASS_FAST_MOVE`（细节需 `@@ READ`） | 被 `endgameSolver.ts`、`pimc.ts`、`neuralSearch.ts` 复用 |
| `src/games/doudizhu/engine/pimc.ts` | 非神经路径的贝叶斯 PIMC 蒙特卡洛搜索 | `runPimcSearch`（细节需 `@@ READ`） | `determinizer.ts`、`fastEngine.ts` |
| `src/games/doudizhu/engine/evaluator.ts` | 位置角色判定、农民攻守动态角色评估与启发式先验打分 | `getPlayerPosition`, `assessFarmerDynamicRole`, `isPerfectInformationGame`, `scoreMovePrior`（细节需 `@@ READ`） | `decomposer.ts`、`cardCounter.ts` |
| `src/games/doudizhu/engine/coach.ts` | 实时胜率条、中文战术建议、极速降级规则建议与复盘同源失误诊断（Blunders） | `evaluateWinRate`, `evaluateWinRateQuickFallback`, `analyzeCoachRecommendation`, `analyzeCoachQuickFallback`, `analyzeMatchBlunders`, `formatPatternLabel` | `ai.ts`、`douzero*`、`endgameSolver.ts` |
| `src/games/doudizhu/engine/ai.worker.ts` | 主 AI Worker（承载 `.df16` 预热、出牌/叫分/加倍与复盘失误分析） | `AIWorkerRequest`, `AIWorkerResponse` | `ai.ts`、`coach.ts`、`douzeroRegistry.ts` |
| `src/games/doudizhu/engine/coach.worker.ts` | 独立轻量教练 Worker（不加载 `.df16` 权重，保障即时响应） | `CoachWorkerRequest`, `CoachWorkerResponse` | `coach.ts` |
| `src/games/doudizhu/engine/aiClient.ts` | 斗地主前端 Worker 代理层（预热广播、取消、超时降级至轻量同步函数） | `warmupDoudizhuNeuralAI`, `requestAIMove`, `requestAIBid`, `requestAIDouble`, `requestWinRate`, `requestCoachAdvice`, `requestBlunders`, `cancelDoudizhuAIRequests` | `ai.worker.ts`、`coach.worker.ts`、`resilientWorker.ts` |
| `src/games/doudizhu/engine/puzzles.ts` | 10 道经 Alpha-Beta 验证的必胜残局定义 | `ENDGAME_PUZZLES`（细节需 `@@ READ`） | `deck.ts`、`types.ts` |
| `src/games/doudizhu/audio/doudizhuSpeech.ts` | 斗地主纯中文牌型与叫分/加倍/报单语音播报规则 | `doudizhuSpeech`, `getPatternAnnouncement`, `getSpokenRank` | `shared/audio/speechEngine.ts` |
| `src/games/doudizhu/components/GameTable.tsx` | 斗地主 2.5D 牌桌主舞台容器（聚合 HUD、人物立绘、出牌区、手牌区、结算与盲测弹窗） | `GameTable` | `TopHudBar`, `TableDrawers`, `PlayerSeat`, `TablePlayedZone`, `HeroActionBar`, `HandBar`, `SettlementModal`, `BlindQuizModal` |
| `src/games/doudizhu/components/TopHudBar.tsx` | 斗地主顶部对称 HUD（大厅/专区/残局导航、记牌器、底牌翻面、教练/托管/工具按钮） | `TopHudBar` | `doudizhuGameStore.ts`、`PlayingCard`、`instantPress.ts` |
| `src/games/doudizhu/components/PlayerSeat.tsx` | 上下家铭牌、加倍/不加倍角标、明牌展开、剩余牌数闹钟与喊话气泡 | `PlayerSeat` | `PlayingCard`、`RoleIcons.tsx` |
| `src/games/doudizhu/components/TablePlayedZone.tsx` | 三家出牌区动态叠牌缩放与双行折行防重叠布局 | `TablePlayedZone` | `PlayingCard`, `STAGE_CARD_WIDTHS`、`doudizhuGameStore.ts` |
| `src/games/doudizhu/components/HandBar.tsx` | 手牌区动态叠牌布局、滑动连选（虚拟舞台坐标逆映射）与教练高亮 | `HandBar`, `resolveCardStripIndex` | `shared/stage`、`PlayingCard` |
| `src/games/doudizhu/components/HeroActionBar.tsx` | 叫/抢/加倍/出牌/提示/托管取消操作栏、切回合防误触守卫与桌面快捷键（`Space`/`Esc`/`H`/`P`） | `HeroActionBar` | `doudizhuGameStore.ts`、`shared/hooks/keyboard.ts` |
| `src/games/doudizhu/components/ReplayScreen.tsx` | 上帝视角复盘界面（时间轴、三家明牌、异步失误诊断、从任意手重打） | `ReplayScreen` | `ReplayTimeline`、`requestBlunders`、`requestWinRate` |

### 德州扑克玩法模块（`src/games/texas-holdem/`，详细符号需 `@@ READ`）

| 路径 | 核心职责 | 关键导出符号 | 上下游依赖 |
| :--- | :--- | :--- | :--- |
| `src/games/texas-holdem/index.ts` | 德州模块注册元数据与入口导出 | `texasHoldemMeta`, `TexasHoldemGame` | 被 `src/games/registry.ts` 注册 |
| `src/games/texas-holdem/TexasHoldemGame.tsx` | 德州玩法入口与子视图路由（`hub`/`table`/复盘） | `TexasHoldemGame` | `holdemGameStore.ts` |
| `src/games/texas-holdem/engine/rules.ts` | 6-Max NLH 规则状态机（盲注、最小加注、Reopen、街道推进） | （需 `@@ READ`） | `deck.ts`、`evaluator.ts`、`sidePots.ts`、`types.ts` |
| `src/games/texas-holdem/engine/evaluator.ts` | 7 牌最大 5 牌牌力评估器 | （需 `@@ READ`） | `types.ts` |
| `src/games/texas-holdem/engine/sidePots.ts` | All-In 主池/多边池精准拆分与结算 | （需 `@@ READ`） | `types.ts` |
| `src/games/texas-holdem/ai/aiClient.ts` | 德州 AI 与 GTO 教练 Worker 客户端 | （需 `@@ READ`） | `ai.worker.ts`、`coach.worker.ts`、`resilientWorker.ts` |
| `src/games/texas-holdem/ai/decision.ts` | 5 风格 AI 决策引擎（融合 GTO 范围、牌面湿润度与范围模型） | （需 `@@ READ`） | `personas.ts`、`gtoRanges.ts`、`boardTexture.ts`、`rangeModel.ts`、`equity.ts` |
| `src/games/texas-holdem/ai/coach.ts` | GTO 教练建议、底池赔率与四条街 EV 复盘评估 | （需 `@@ READ`） | `equity.ts`、`gtoRanges.ts`、`boardTexture.ts` |
| `src/games/texas-holdem/store/holdemGameStore.ts` | 德州对局状态、街道快照分支重演、Outs 盲测与快捷键联动 | （需 `@@ READ`） | `engine/*`、`ai/aiClient.ts`、`holdemProfileStore.ts` |
| `src/games/texas-holdem/components/HoldemTable.tsx` | 6 人椭圆牌桌主界面（整合座位、行动条、GTO HUD、范围矩阵、Outs 弹窗） | （需 `@@ READ`） | `ActionControlBar`, `ActionTicker`, `CoachHudPanel`, `PreflopRangeMatrix`, `OutsQuizModal`, `HandReviewModal` |

---

## 3. 硬性约束与历史踩坑备忘

1. **零偷牌公平性红线（斗地主 AI）**：标准对战（`matchMode: 'standard'` 且非全明牌）下，`chooseBestMove`、`encodeDouZeroState` 与 `determinizer.ts` 严禁读取隐藏对手/队友手牌；仅允许依据己方手牌、公开 `moveHistory`/`bidHistory`/`doubleChoices`/`mingpaiSeats`、公开 `bottomCards` 与剩余张数推理。Exact Alpha-Beta 算杀仅限 `master` 且 `isPerfectInformationGame` 为真时触发。
2. **主线程零重算与双 Worker 隔离**：绝不可在主线程同步执行 PIMC、神经多世界搜索或 Alpha-Beta；`aiClient.ts` 超时降级必须走 `<5ms` 的 `casual` 或 `QuickFallback`。`coach.worker.ts` 禁止加载 3 个 `.df16` 大模型（总计 ~8.8 MB 磁盘 / 解码后数十 MB 内存），以防阻塞实时教练与胜率条。
3. **DouZero `.df16` 二进制与门控对齐**：`public/models/douzero/{landlord,landlord_up,landlord_down}.df16` 为自定义 FP16 格式（32B Header，magic `0x36314644`，支持 `WP`/`ADP` 双目标；`ADP` Q 值与炸弹倍数 `2^bombs` 联动）。LSTM 推理严格使用 ONNX 门控顺序 `[i, o, f, c]`，从 PyTorch `.ckpt` 转换时必须重排 `[i, f, g, o]` → `[i, o, f, c]`。模型文件均 > 2.8 MB，禁止内联至源码或上下文包。
4. **虚拟舞台坐标与触控适配**：弹窗必须经 `StagePortal` 挂载以跟随横屏旋转/缩放；手牌滑动连选依赖 `clientToStagePoint` 逆映射，修改 `HandBar` 布局或 `--card-lg-w`（`84px`）时须同步校准。顶部/抽屉高频按钮须使用 `bindInstantPress` + `ios-hit-extend` 避免 iOS Safari 触控延迟与热区偏小。
5. **交互与语音防错红线**：
   - 桌面快捷键（斗地主 `Space/Esc/H/P`、德州 `F/C/R/M`）必须用 `isTextInputFocused(e.target)` 拦截输入焦点，且弹窗打开时禁用。
   - 斗地主语音播报（`doudizhuSpeech.ts`）严禁出现任何 ASCII 字母（`J/Q/K/A` 须读作 `勾/圈/老凯(单)或凯(组合)/尖`，由 `doudizhuSpeech.test.ts` 守卫）。
   - 三家结算 `beanDeltas` 之和必须恒为 `0`（零和守恒，由 30 局全 AI 压测守卫）。
6. **跨平台与部署注意点**：
   - GitHub Actions 部署在 Linux (`ubuntu-latest`)，所有 `import` 路径与静态资源文件名必须严格区分大小写。
   - `scripts/convert-douzero-df16.mjs` 中硬编码调用了 `curl.exe`，在 macOS/Linux 上执行转换脚本前需改为 `curl`。
   - `public/sw.js` 使用构建期占位符 `__BUILD_HASH__` / `__MODEL_HASH__`，升级 `.df16` 模型或静态资源时需确认构建脚本正确替换缓存桶名，避免 PWA 旧缓存锁死。

---

## 4. 常用手动验证命令清单

### Windows PowerShell

```powershell
# 安装依赖
npm ci

# 运行全部 Vitest 单元测试（含斗地主 30 局 AI 压测、神经 AI、残局、德州规则与边池）
npm test

# 按需单测（示例：斗地主规则 / 语音 / AI / 德州边池）
npx vitest run src/games/doudizhu/engine/rules.test.ts
npx vitest run src/games/doudizhu/audio/doudizhuSpeech.test.ts
npx vitest run src/games/doudizhu/engine/ai.test.ts
npx vitest run src/games/texas-holdem/engine/sidePots.test.ts

# TypeScript 严格类型校验
npm run lint

# 生产构建（含 tsc -b）与本地预览
npm run build
npm run preview

# 本地开发服务器（监听 0.0.0.0:3000，便于手机局域网真机调试）
npm run dev

# 重新转换 DouZero FP16 模型权重（默认 ADP，可选 --variant=wp）
node scripts/convert-douzero-df16.mjs --variant=adp
```

### macOS & Linux

```bash
# 安装依赖
npm ci

# 运行全部单元测试
npm test

# 按需单测或监听模式
npx vitest run src/games/doudizhu/engine/neuralAi.test.ts
npm run test:watch

# TypeScript 类型校验 + 生产打包
npm run lint && npm run build

# 本地开发与预览
npm run dev
npm run preview
```
