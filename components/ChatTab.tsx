
import { useState, useEffect } from 'react';

interface ChatTabProps {
  broker: any;
  selectedProvider: any;
  message: string;
  setMessage: (message: string) => void;
}

export default function ChatTab({ 
  broker, 
  selectedProvider, 
  message, 
  setMessage 
}: ChatTabProps) {

  const [messages, setMessages] = useState<any[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifyingMessageId, setVerifyingMessageId] = useState<string | null>(null);

  const parseErrorDetail = async (response: Response) => {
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
  };

  const getFriendlyErrorMessage = (message: string) => {
    if (message.includes("missing revert data")) {
      return "服务拒绝请求：请确认已在“服务”标签页完成验证，并确保账户余额充足。";
    }
    if (message.includes("insufficient balance")) {
      return "账本可用余额不足，请在“账户”标签页充值并等待交易确认。";
    }
    return message;
  };

  const fetchLedgerBalance = async () => {
    if (!broker) return null;
    try {
      console.log("[ChatTab] fetching ledger balance...");
      const { ledgerInfo } = await broker.ledger.ledger.getLedgerWithDetail();
      const toEth = (value: bigint | string | number) => {
        const raw = typeof value === "bigint" ? value : BigInt(value);
        return Number(raw) / 1e18;
      };
      const total = toEth(ledgerInfo?.[0] ?? BigInt(0));
      const locked = toEth(ledgerInfo?.[1] ?? BigInt(0));
      const available = Math.max(total - locked, 0);
      console.log("[ChatTab] ledger balance", { total, locked, available, ledgerInfo });
      return { total, locked, available };
    } catch (err) {
      console.error("[ChatTab] 获取账本失败:", err);
      return null;
    }
  };

  // 重置消息历史
  useEffect(() => {
    if (selectedProvider) {
      setMessages([]);
    }
  }, [selectedProvider]);

  // 发送消息（基础版本）
  const sendMessage = async () => {
    if (!broker || !selectedProvider || !inputMessage.trim()) return;

    const userMsg = { role: "user", content: inputMessage };
    setMessages((prev) => [...prev, userMsg]);
    setInputMessage("");
    setLoading(true);

    try {
      const acknowledged = await broker.inference.userAcknowledged(
        selectedProvider.address
      );
      if (!acknowledged) {
        throw new Error("该服务尚未验证，请在“服务”标签页点击“验证服务”。");
      }

      const metadata = await broker.inference.getServiceMetadata(selectedProvider.address);
      console.log("[ChatTab] service metadata", metadata);
      
      // Check inference account balance instead of ledger
      console.log("[ChatTab] checking inference account balance...");
      const account = await broker.inference.getAccount(selectedProvider.address);
      console.log("[ChatTab] inference account", account);
      
      // account[2] = used, account[3] = allocated
      const used = BigInt(account[2]);
      const allocated = BigInt(account[3]);
      const availableBigInt = allocated - used;
      const available = Number(availableBigInt) / 1e18;
      
      console.log("[ChatTab] inference balance", { 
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

      const headers = await broker.inference.getRequestHeaders(
        selectedProvider.address,
        JSON.stringify([userMsg])
      );
      
      console.log("[ChatTab] request headers", headers);
      console.log("[ChatTab] request body", {
        messages: [userMsg],
        model: metadata.model,
        stream: false,
      });

      // Use the proxy endpoint for CORS support
      const requestUrl = `${metadata.endpoint}/chat/completions`;
      console.log("[ChatTab] request URL", requestUrl);
      
      const response = await fetch(requestUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          messages: [userMsg],
          model: metadata.model,
          stream: false,
        }),
      });

      if (!response.ok) {
        const detail = await parseErrorDetail(response);
        console.error("[ChatTab] request failed", {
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
        throw new Error("服务未返回有效的消息内容");
      }

      const aiMsg = {
        role: "assistant",
        content: aiContent,
        id: result?.id,
        verified: false,
      };
      
      setMessages((prev) => [...prev, aiMsg]);

      // 处理验证和计费
      if (result?.id) {
        setVerifyingMessageId(result.id);
        setMessage("正在验证响应...");
        
        try {
          await broker.inference.processResponse(
            selectedProvider.address,
            aiContent,
            result.id
          );
          
          setMessages((prev) => 
            prev.map(msg => 
              msg.id === result.id 
                ? { ...msg, verified: true }
                : msg
            )
          );
          setMessage("响应验证成功");
        } catch (verifyErr) {
          console.error("验证失败:", verifyErr);
          setMessage("响应验证失败");
          // 标记验证失败
          setMessages((prev) => 
            prev.map(msg => 
              msg.id === result.id 
                ? { ...msg, verified: false, verifyError: true }
                : msg
            )
          );
        } finally {
          setVerifyingMessageId(null);
          setTimeout(() => setMessage(""), 3000);
        }
      }
    } catch (err) {
      const messageText = err instanceof Error ? err.message : String(err);
      const friendly = getFriendlyErrorMessage(messageText);
      setMessage(friendly);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "错误: " + friendly,
        },
      ]);
    }
    setLoading(false);
  };

  if (!selectedProvider) {
    return (
      <div>
        <h2>AI 聊天</h2>
        <p>请先选择并验证服务</p>
      </div>
    );
  }

  return (
    <div>
      <h2>AI 聊天</h2>
      <div style={{ marginBottom: "10px", fontSize: "14px", color: "#666" }}>
        当前服务: {selectedProvider.name} - {selectedProvider.model}
      </div>
      
      <div
        style={{
          height: "300px",
          overflowY: "auto",
          border: "1px solid #ddd",
          padding: "10px",
          marginBottom: "10px",
        }}
      >
        {messages.length === 0 ? (
          <div style={{ color: "#666", fontStyle: "italic" }}>
            开始与 AI 对话...
          </div>
        ) : (
          messages.map((msg, i) => (
            <div key={i} style={{ marginBottom: "10px" }}>
              <strong>{msg.role === "user" ? "你" : "AI"}:</strong> {msg.content}
              {msg.role === "assistant" && msg.id && (
                <span style={{ 
                  marginLeft: "10px", 
                  fontSize: "12px",
                  color: msg.verifyError ? "#dc3545" : 
                         msg.verified ? "#28a745" : 
                         verifyingMessageId === msg.id ? "#ffc107" : "#6c757d"
                }}>
                  {msg.verifyError ? "❌ 验证失败" :
                   msg.verified ? "✓ 已验证" : 
                   verifyingMessageId === msg.id ? "⏳ 验证中..." : "⚠️ 未验证"}
                </span>
              )}
            </div>
          ))
        )}
      </div>

      <div style={{ display: "flex" }}>
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !loading && sendMessage()}
          placeholder="输入消息..."
          style={{ flex: 1, padding: "5px", marginRight: "10px" }}
        />
        <button
          onClick={sendMessage}
          disabled={loading || !inputMessage.trim()}
          style={{ padding: "5px 15px" }}
        >
          {loading ? "发送中..." : "发送"}
        </button>
      </div>
    </div>
  );
}