import { useState, useEffect, useCallback } from "react";

interface UseTradingBotParams {
  broker: any;
  provider: any;
  pollInterval?: number;
}

interface VerificationState {
  status: "idle" | "verifying" | "verified" | "failed";
  messageId?: string;
  error?: string;
}

export function useTradingBot({
  broker,
  provider,
  pollInterval = 15000,
}: UseTradingBotParams) {
  const [symbol, setSymbol] = useState("BTCUSDT");
  const [priceData, setPriceData] = useState<{ symbol: string; price: number } | null>(null);
  const [priceStatus, setPriceStatus] =
    useState<"idle" | "loading" | "success" | "error">("idle");
  const [priceError, setPriceError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const [advice, setAdvice] = useState("");
  const [adviceStatus, setAdviceStatus] =
    useState<"idle" | "loading" | "success" | "error">("idle");
  const [adviceError, setAdviceError] = useState<string | null>(null);
  const [verification, setVerification] = useState<VerificationState>({ status: "idle" });
  const [ledgerBalance, setLedgerBalance] = useState<{
    total: number;
    locked: number;
    available: number;
  } | null>(null);

  const normalizedSymbol = symbol.trim().toUpperCase();

  const parseErrorDetail = useCallback(async (response: Response) => {
    const contentType = response.headers.get("content-type") || "";
    try {
      if (contentType.includes("application/json")) {
        const data = await response.json();
        if (typeof data === "string") return data;
        if (data?.error) {
          if (typeof data.error === "string") return data.error;
          if (data.error?.message) return data.error.message;
        }
        return JSON.stringify(data);
      }
      return await response.text();
    } catch {
      return null;
    }
  }, []);

  const toEthNumber = (value: bigint | string | number) => {
    const raw = typeof value === "bigint" ? value : BigInt(value);
    return Number(raw) / 1e18;
  };

  const fetchLedgerBalance = useCallback(async () => {
    if (!broker) return null;
    try {
      console.log("[TradingBot] fetching ledger balance...");
      const { ledgerInfo } = await broker.ledger.ledger.getLedgerWithDetail();
      const total = toEthNumber(ledgerInfo?.[0] ?? BigInt(0));
      const locked = toEthNumber(ledgerInfo?.[1] ?? BigInt(0));
      const available = Math.max(total - locked, 0);
      const result = { total, locked, available };
      console.log("[TradingBot] ledger balance", { ...result, ledgerInfo });
      setLedgerBalance(result);
      return result;
    } catch (err) {
      console.error("[TradingBot] 获取账本失败:", err);
      setLedgerBalance(null);
      return null;
    }
  }, [broker]);

  const fetchPrice = useCallback(async () => {
    if (!normalizedSymbol) {
      return;
    }

    setPriceStatus("loading");
    setPriceError(null);

    try {
      const response = await fetch(
        `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${normalizedSymbol}`
      );
      if (!response.ok) {
        const detail = await parseErrorDetail(response);
        throw new Error(
          `Binance API 返回错误: ${response.status}${detail ? ` - ${detail}` : ""}`
        );
      }
      const data = await response.json();
      const price = parseFloat(data.price);
      if (Number.isNaN(price)) {
        throw new Error("无法解析 Binance 价格数据");
      }
      setPriceData({ symbol: normalizedSymbol, price });
      setLastUpdated(Date.now());
      setPriceStatus("success");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setPriceStatus("error");
      setPriceError(message);
    }
  }, [normalizedSymbol]);

  useEffect(() => {
    fetchPrice();
  }, [fetchPrice]);

  useEffect(() => {
    fetchLedgerBalance();
  }, [fetchLedgerBalance]);

  useEffect(() => {
    if (!pollInterval) return;
    const timer = setInterval(fetchPrice, pollInterval);
    return () => clearInterval(timer);
  }, [fetchPrice, pollInterval]);

  useEffect(() => {
    setAdvice("");
    setAdviceStatus("idle");
    setAdviceError(null);
    setVerification({ status: "idle" });
  }, [provider]);

  const requestAdvice = useCallback(async () => {
    if (!broker || !provider) {
      setAdviceStatus("error");
      setAdviceError("请先选择并验证服务提供者");
      return;
    }

    setAdviceStatus("loading");
    setAdviceError(null);
    setVerification({ status: "idle" });

    try {
      const metadata = await broker.inference.getServiceMetadata(provider.address);
      console.log("[TradingBot] service metadata", metadata);
      
      if (!metadata?.endpoint) {
        throw new Error("所选服务未提供 endpoint");
      }

      // Check inference account balance instead of ledger
      console.log("[TradingBot] checking inference account balance...");
      const account = await broker.inference.getAccount(provider.address);
      console.log("[TradingBot] inference account", account);
      
      // account[2] = used, account[3] = allocated
      const used = BigInt(account[2]);
      const allocated = BigInt(account[3]);
      const availableBigInt = allocated - used;
      const available = Number(availableBigInt) / 1e18;
      
      console.log("[TradingBot] inference balance", { 
        used: used.toString(),
        allocated: allocated.toString(),
        available: availableBigInt.toString(),
        availableA0GI: available
      });
      
      if (available <= 0) {
        throw new Error(
          `推理账户余额不足 (当前 ${available.toFixed(4)} A0GI)。请在"服务"标签页为此服务充值。`
        );
      }

      const snapshot = priceData
        ? `最新价格: ${priceData.price.toFixed(4)} USD @ ${new Date(
            lastUpdated ?? Date.now()
          ).toLocaleString()}`
        : "暂未获取到最新价格，请结合你的市场信息给出建议";

      const instruction = `你是一名加密货币永续合约交易助手。基于最新的 Binance Futures 数据，给出简短的策略建议（多/空/观望），并包含入场价、止损和止盈水平。`;
      const userMsg = [
        {
          role: "user",
          content: `${instruction}\n标的: ${normalizedSymbol}\n${snapshot}\n请返回结构化文本，例如:\nOutlook: ...\nEntry: ...\nStopLoss: ...\nTakeProfit: ...\nReasoning: ...`,
        },
      ];

      const headers = await broker.inference.getRequestHeaders(
        provider.address,
        JSON.stringify(userMsg)
      );
      
      console.log("[TradingBot] request headers", headers);
      console.log("[TradingBot] request body", {
        messages: userMsg,
        model: metadata.model,
        stream: false,
      });

      // Use the proxy endpoint for CORS support
      const requestUrl = `${metadata.endpoint}/chat/completions`;
      console.log("[TradingBot] request URL", requestUrl);
      
      const response = await fetch(requestUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          messages: userMsg,
          model: metadata.model,
          stream: false,
        }),
      });

      if (!response.ok) {
        const detail = await parseErrorDetail(response);
        console.error("[TradingBot] request failed", {
          status: response.status,
          statusText: response.statusText,
          detail,
          url: response.url,
          headers: Object.fromEntries(response.headers.entries())
        });
        throw new Error(
          `服务响应失败: ${response.status}${detail ? ` - ${detail}` : ""}`
        );
      }

      const result = await response.json();
      const aiContent = result?.choices?.[0]?.message?.content?.trim();

      if (!aiContent) {
        throw new Error("服务未返回建议内容");
      }

      setAdvice(aiContent);
      setAdviceStatus("success");

      if (result.id) {
        setVerification({ status: "verifying", messageId: result.id });
        try {
          await broker.inference.processResponse(
            provider.address,
            aiContent,
            result.id
          );
          setVerification({ status: "verified", messageId: result.id });
        } catch (verifyErr) {
          const verifyMessage =
            verifyErr instanceof Error ? verifyErr.message : String(verifyErr);
          setVerification({
            status: "failed",
            messageId: result.id,
            error: verifyMessage,
          });
        }
      } else {
        setVerification({
          status: "failed",
          error: "无响应 ID，无法验证该建议",
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setAdvice("");
      setAdviceStatus("error");
      setAdviceError(message);
      setVerification({
        status: "failed",
        error: message,
      });
    }
  }, [
    broker,
    provider,
    normalizedSymbol,
    priceData,
    lastUpdated,
    parseErrorDetail,
    fetchLedgerBalance,
    ledgerBalance,
  ]);

  const updateSymbol = (value: string) => {
    setSymbol(value.toUpperCase().replace(/\s/g, ""));
  };

  return {
    symbol: normalizedSymbol,
    setSymbol: updateSymbol,
    priceData,
    priceStatus,
    priceError,
    lastUpdated,
    fetchPrice,
    ledgerBalance,
    refreshLedgerBalance: fetchLedgerBalance,
    advice,
    adviceStatus,
    adviceError,
    verification,
    requestAdvice,
  };
}

