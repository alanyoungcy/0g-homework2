# 0G Broker Starter Kit

这是一个使用 0G Serving Broker 的简单示例项目，专为初学者设计，展示如何构建去中心化 AI 应用。

## 功能概览

本项目实现了 0G Serving Broker 的核心功能：

1. **Broker 实例构建** - 创建和初始化 broker 连接
2. **账户充值** - 管理账本和充值 A0GI 代币
3. **服务验证** - 验证 AI 服务提供者
4. **Chat 对话** - 与 AI 模型进行交互
5. **内容验证** - 验证 AI 回复的真实性
6. **交易机器人** - 通过 0G Compute Network 调用自定义推理服务，自动获取 Binance 永续合约价格并生成策略建议

## 核心概念

### 1. Broker 实例
```typescript
import { createZGComputeNetworkBroker } from '@0glabs/0g-serving-broker';

// 使用钱包签名者创建 broker
const broker = await createZGComputeNetworkBroker(signer);
```

### 2. 账本管理
```typescript
// 创建账本并充值
await broker.ledger.addLedger(amount);

// 为已有账本充值
await broker.ledger.depositFund(amount);

// 查询账本信息
const { ledgerInfo } = await broker.ledger.ledger.getLedgerWithDetail();
```

### 3. 服务验证
```typescript
// 获取服务元数据
const metadata = await broker.inference.getServiceMetadata(providerAddress);

// 验证服务（acknowledge）
await broker.inference.acknowledge(providerAddress);

// 检查是否已验证
const isAcknowledged = await broker.inference.userAcknowledged(providerAddress);
```

### 4. Chat 对话
```typescript
// 获取请求头（包含认证信息）
const headers = await broker.inference.getRequestHeaders(
  providerAddress,
  JSON.stringify(messages)
);

// 发送请求到 AI 服务
const response = await fetch(`${endpoint}/chat/completions`, {
  method: 'POST',
  headers: { ...headers },
  body: JSON.stringify({ messages, model, stream: true })
});
```

### 5. 内容验证
```typescript
// 处理响应并验证内容
const isValid = await broker.inference.processResponse(
  providerAddress,
  responseContent,
  chatId
);
```

## 快速开始

### 安装依赖
```bash
pnpm install
```

### 配置项目

1. 在 `pages/_app.tsx` 中设置 WalletConnect Project ID：
```typescript
const config = getDefaultConfig({
  appName: '0G Broker Starter Kit',
  projectId: 'YOUR_PROJECT_ID', // 从 https://cloud.walletconnect.com 获取
  chains: [zgTestnet], // 0G 测试网
  ssr: true,
});
```

### 运行项目
```bash
pnpm run dev
```

访问 http://localhost:3000

## 使用流程

1. **连接钱包** - 使用 MetaMask 或其他钱包连接到 0G 测试网
2. **创建账本** - 在"账户管理"标签页创建账本并充值 A0GI
3. **验证服务** - 在"服务验证"标签页选择并验证 AI 服务提供者
4. **开始对话** - 在"Chat 对话"标签页与 AI 进行交互
5. **验证内容** - 点击"验证内容"按钮验证 AI 回复的真实性
6. **交易机器人** - 在“交易机器人”标签页选择 Binance 交易对（如 BTCUSDT）、刷新价格，随后一键调用已验证的 compute 服务生成策略建议，并实时查看验证状态

## 交易机器人工作流

1. 在“服务”标签页中使用搜索或地址导入，定位承载交易模型的 provider，并完成 `acknowledge` 验证。
2. 切换到“交易机器人”标签页，选择需要跟踪的永续合约交易对（支持自定义输入或快速按钮）。
3. 组件会轮询 `https://fapi.binance.com/fapi/v1/ticker/price` 获取 Binance Futures 最新价格，并展示最近更新时间。
4. 点击“获取交易建议”后，前端通过 `broker.inference.getRequestHeaders` 与已验证服务通信，附带市场快照请求策略。
5. 返回内容会被自动显示，同时触发 `broker.inference.processResponse` 验证，面板会显示“验证中/已验证/验证失败”等状态。

如需定制，可在 `hooks/useTradingBot.ts` 中调整轮询间隔、消息模板或格式化逻辑。

## 分享作品

完成交易机器人后，可将代码推送到 GitHub 仓库，并在课程作业或社区中以仓库链接的形式分享。建议在仓库 README 中补充：

- 使用的 provider 地址及模型名称
- 演示视频或截图
- 运行步骤（`pnpm install && pnpm dev`）
- 自定义策略或提示词说明

## 项目结构

```
0g-web-startkit/
├── components/           # React 组件
│   ├── LedgerManager.tsx    # 账户管理组件
│   ├── ServiceVerifier.tsx  # 服务验证组件
│   └── ChatInterface.tsx    # Chat 对话组件
├── hooks/               # 自定义 React Hooks
│   └── use0GBroker.ts       # Broker 管理 Hook
├── pages/               # Next.js 页面
│   ├── _app.tsx            # 应用配置
│   └── index.tsx           # 主页
└── styles/              # 样式文件
    └── globals.css         # 全局样式
```

## 相关资源

- [0G Labs 文档](https://docs.0g.ai)
- [0G Serving Broker NPM](https://www.npmjs.com/package/@0glabs/0g-serving-broker)
- [WalletConnect](https://cloud.walletconnect.com)
