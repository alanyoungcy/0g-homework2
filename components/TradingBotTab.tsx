import { useEffect } from "react";
import { useTradingBot } from "../hooks/useTradingBot";

interface TradingBotTabProps {
  broker: any;
  selectedProvider: any;
  setMessage: (value: string) => void;
}

const presetSymbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"];

export default function TradingBotTab({
  broker,
  selectedProvider,
  setMessage,
}: TradingBotTabProps) {
  const {
    symbol,
    setSymbol,
    priceData,
    priceStatus,
    priceError,
    lastUpdated,
    fetchPrice,
    ledgerBalance,
    refreshLedgerBalance,
    advice,
    adviceStatus,
    adviceError,
    verification,
    requestAdvice,
  } = useTradingBot({ broker, provider: selectedProvider });

  useEffect(() => {
    if (adviceStatus === "success") {
      setMessage("交易建议获取成功");
    } else if (adviceStatus === "error" && adviceError) {
      setMessage(adviceError);
    }
  }, [adviceStatus, adviceError, setMessage]);

  useEffect(() => {
    if (verification.status === "verified") {
      setMessage("交易建议已通过验证");
    } else if (verification.status === "failed" && verification.error) {
      setMessage(`交易建议验证失败: ${verification.error}`);
    } else if (verification.status === "verifying") {
      setMessage("正在验证交易建议...");
    }
  }, [verification, setMessage]);

  const handleRequestAdvice = async () => {
    setMessage("正在请求交易建议...");
    await requestAdvice();
  };

  if (!broker) {
    return (
      <div>
        <h2>交易机器人</h2>
        <p>Broker 初始化中...</p>
      </div>
    );
  }

  if (!selectedProvider) {
    return (
      <div>
        <h2>交易机器人</h2>
        <p>请先在“服务”标签页中选择并验证一个可用的 AI 服务提供者。</p>
      </div>
    );
  }

  const renderVerificationLabel = () => {
    switch (verification.status) {
      case "verifying":
        return "⏳ 验证中...";
      case "verified":
        return "✓ 已验证";
      case "failed":
        return `❌ 验证失败${verification.error ? `：${verification.error}` : ""}`;
      default:
        return "⚠️ 尚未验证";
    }
  };

  return (
    <div>
      <h2>交易机器人</h2>
      <div style={{ marginBottom: "15px", fontSize: "14px", color: "#555" }}>
        当前服务：{selectedProvider.name} - {selectedProvider.model}
        <br />
        地址：{selectedProvider.address}
      </div>

      <div
        style={{
          border: "1px solid #eee",
          padding: "12px",
          borderRadius: "6px",
          marginBottom: "20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <div>
          <div style={{ fontSize: "13px", color: "#666" }}>账本总余额</div>
          <strong>{ledgerBalance ? ledgerBalance.total.toFixed(4) : "--"} A0GI</strong>
        </div>
        <div>
          <div style={{ fontSize: "13px", color: "#666" }}>可用余额</div>
          <strong style={{ color: ledgerBalance && ledgerBalance.available > 0 ? "#28a745" : "#dc3545" }}>
            {ledgerBalance ? ledgerBalance.available.toFixed(4) : "--"} A0GI
          </strong>
        </div>
        <div>
          <div style={{ fontSize: "13px", color: "#666" }}>锁定中</div>
          <strong>{ledgerBalance ? ledgerBalance.locked.toFixed(4) : "--"} A0GI</strong>
        </div>
        <button
          onClick={refreshLedgerBalance}
          style={{ padding: "6px 12px", border: "1px solid #ccc", borderRadius: "4px" }}
        >
          刷新余额
        </button>
      </div>

      <div
        style={{
          border: "1px solid #eee",
          padding: "15px",
          borderRadius: "6px",
          marginBottom: "20px",
        }}
      >
        <h3 style={{ marginTop: 0 }}>选择交易对</h3>
        <div style={{ display: "flex", gap: "10px", marginBottom: "10px" }}>
          <input
            type="text"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="例如 BTCUSDT"
            style={{ flex: 1, padding: "6px" }}
          />
          <button onClick={fetchPrice} style={{ padding: "6px 12px" }}>
            刷新价格
          </button>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          {presetSymbols.map((item) => (
            <button
              key={item}
              onClick={() => setSymbol(item)}
              style={{
                padding: "6px 12px",
                border: "1px solid #ddd",
                background: symbol === item ? "#007bff" : "white",
                color: symbol === item ? "white" : "#333",
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          border: "1px solid #eee",
          padding: "15px",
          borderRadius: "6px",
          marginBottom: "20px",
        }}
      >
        <h3 style={{ marginTop: 0 }}>Binance 永续合约价格</h3>
        {priceStatus === "loading" && <p>正在获取 {symbol} 最新价格...</p>}
        {priceStatus === "error" && (
          <p style={{ color: "#dc3545" }}>获取价格失败：{priceError}</p>
        )}
        {priceStatus === "success" && priceData && (
          <p style={{ fontSize: "18px", margin: "10px 0" }}>
            {priceData.symbol}: ${priceData.price.toFixed(4)}
          </p>
        )}
        {lastUpdated && (
          <div style={{ fontSize: "13px", color: "#666" }}>
            最近更新：{new Date(lastUpdated).toLocaleString()}
          </div>
        )}
      </div>

      <div
        style={{
          border: "1px solid #eee",
          padding: "15px",
          borderRadius: "6px",
        }}
      >
        <h3 style={{ marginTop: 0 }}>交易建议</h3>
        <p style={{ fontSize: "14px", color: "#555" }}>
          点击下方按钮后，机器人会携带最新价格信息调用 0G Compute Network
          服务，并返回策略建议。
        </p>
        <button
          onClick={handleRequestAdvice}
          disabled={adviceStatus === "loading"}
          style={{
            padding: "8px 16px",
            background: "#28a745",
            color: "white",
            border: "none",
            cursor: adviceStatus === "loading" ? "not-allowed" : "pointer",
            borderRadius: "4px",
          }}
        >
          {adviceStatus === "loading" ? "请求中..." : "获取交易建议"}
        </button>

        {adviceError && (
          <div style={{ marginTop: "10px", color: "#dc3545" }}>{adviceError}</div>
        )}

        {advice && (
          <div
            style={{
              marginTop: "15px",
              background: "#f7f9fc",
              border: "1px solid #e1e7ef",
              padding: "12px",
              borderRadius: "4px",
              whiteSpace: "pre-wrap",
            }}
          >
            {advice}
          </div>
        )}

        <div style={{ marginTop: "10px", fontSize: "14px", color: "#555" }}>
          验证状态：{renderVerificationLabel()}
        </div>
      </div>
    </div>
  );
}

