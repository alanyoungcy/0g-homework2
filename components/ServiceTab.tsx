
import { useState, useEffect, useMemo } from 'react';

interface ServiceTabProps {
  broker: any;
  selectedProvider: any;
  setSelectedProvider: (provider: any) => void;
  message: string;
  setMessage: (message: string) => void;
}

export default function ServiceTab({ 
  broker, 
  selectedProvider, 
  setSelectedProvider, 
  message, 
  setMessage 
}: ServiceTabProps) {

  const [providers, setProviders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [manualAddress, setManualAddress] = useState("");
  const [manualLoading, setManualLoading] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [inferenceBalance, setInferenceBalance] = useState<{
    total: number;
    locked: number;
    available: number;
  } | null>(null);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositLoading, setDepositLoading] = useState(false);

  // 获取服务列表
  const fetchProviders = async () => {
    if (!broker) return;

    setLoading(true);
    try {
      const services = await broker.inference.listService();
      const list = services.map((s: any) => ({
        address: s.provider || "",
        name: s.name || s.model || "Unknown",
        model: s.model || "Unknown",
      }));
      setProviders(list);
      if (list.length > 0 && !selectedProvider) {
        setSelectedProvider(list[0]);
      }
    } catch (err) {
      console.error("获取服务失败:", err);
    }
    setLoading(false);
  };

  // 自动获取服务列表
  useEffect(() => {
    fetchProviders();
  }, [broker]);

  // 过滤后的服务列表
  const filteredProviders = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase();
    if (!keyword) {
      return providers;
    }
    return providers.filter((p) =>
      [p.name, p.model, p.address]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(keyword))
    );
  }, [providers, searchKeyword]);

  const handleSelectProvider = (address: string) => {
    const provider = providers.find(
      (item) => item.address.toLowerCase() === address.toLowerCase()
    );
    setSelectedProvider(provider || null);
  };

  // 手动添加服务
  const handleManualImport = async () => {
    if (!broker || !manualAddress.trim()) return;

    const address = manualAddress.trim();
    setManualLoading(true);
    setManualError(null);

    try {
      const metadata = await broker.inference.getServiceMetadata(address);
      const providerEntry = {
        address,
        name: metadata.name || metadata.model || "自定义服务",
        model: metadata.model || "Unknown",
      };

      setProviders((prev) => {
        const exists = prev.some(
          (p) => p.address.toLowerCase() === address.toLowerCase()
        );
        if (exists) {
          return prev.map((p) =>
            p.address.toLowerCase() === address.toLowerCase() ? providerEntry : p
          );
        }
        return [...prev, providerEntry];
      });

      setSelectedProvider(providerEntry);
      setMessage("已从地址导入服务");
    } catch (err) {
      console.error("导入服务失败:", err);
      setManualError("无法从该地址获取服务信息");
      setMessage("手动导入失败");
    } finally {
      setManualLoading(false);
    }
  };

  // 获取推理账户余额
  const fetchInferenceBalance = async () => {
    if (!broker || !selectedProvider) {
      setInferenceBalance(null);
      return;
    }

    try {
      console.log("[ServiceTab] fetching inference balance for", selectedProvider.address);
      const account = await broker.inference.getAccount(selectedProvider.address);
      console.log("[ServiceTab] inference account", account);
      
      // account structure: [user, provider, used, allocated, lockedFund, ...]
      // account[0] = user address, account[1] = provider address
      // account[2] = used (amount already spent)
      // account[3] = allocated (total amount allocated to this provider)
      // account[4] = lockedFund
      const used = BigInt(account[2]);
      const allocated = BigInt(account[3]);
      const locked = BigInt(account[4]);
      
      const availableBigInt = allocated - used;
      const available = Number(availableBigInt) / 1e18;
      const total = Number(allocated) / 1e18;
      const lockedNum = Number(locked) / 1e18;
      
      setInferenceBalance({ 
        total, 
        locked: lockedNum, 
        available
      });
      console.log("[ServiceTab] inference balance", { 
        used: used.toString(),
        allocated: allocated.toString(),
        available: availableBigInt.toString(),
        availableA0GI: available
      });
    } catch (err) {
      console.error("[ServiceTab] 获取推理账户余额失败:", err);
      setInferenceBalance(null);
    }
  };

  // 充值到推理账户
  const depositToInference = async () => {
    if (!broker || !selectedProvider || !depositAmount) return;

    setDepositLoading(true);
    try {
      const amount = parseFloat(depositAmount);
      const amountInWei = BigInt(Math.floor(amount * 1e18));
      
      console.log("[ServiceTab] transferring to inference", { 
        provider: selectedProvider.address, 
        amount, 
        amountInWei: amountInWei.toString() 
      });
      
      await broker.ledger.transferFund(
        selectedProvider.address,
        'inference',
        amountInWei
      );
      
      setMessage(`成功向推理账户充值 ${amount} A0GI`);
      setDepositAmount("");
      await fetchInferenceBalance();
    } catch (err) {
      console.error("[ServiceTab] 推理账户充值失败:", err);
      setMessage("推理账户充值失败: " + (err instanceof Error ? err.message : String(err)));
    }
    setDepositLoading(false);
  };

  // 验证服务
  const verifyService = async () => {
    if (!broker || !selectedProvider) return;

    setLoading(true);
    try {
      await broker.inference.acknowledgeProviderSigner(selectedProvider.address);
      setMessage("服务验证成功");
    } catch (err) {
      console.error("服务验证失败:", err);
      setMessage("服务验证失败");
    }
    setLoading(false);
  };

  // 当选中的服务变化时，获取推理账户余额
  useEffect(() => {
    fetchInferenceBalance();
  }, [selectedProvider, broker]);

  return (
    <div>
      <h2>服务列表</h2>
      {providers.length > 0 ? (
        <div>
          <div style={{ marginBottom: "10px" }}>
            <input
              type="text"
              placeholder="搜索名称/模型/地址"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              style={{ width: "100%", padding: "5px" }}
            />
          </div>

          {filteredProviders.length > 0 ? (
            <select
              value={selectedProvider?.address || ""}
              onChange={(e) => handleSelectProvider(e.target.value)}
              style={{
                padding: "5px",
                width: "100%",
                marginBottom: "10px",
              }}
            >
              {filteredProviders.map((p) => (
                <option key={p.address} value={p.address}>
                  {`${p.name} - ${p.model} (${p.address.slice(0, 6)}...${p.address.slice(-4)})`}
                </option>
              ))}
            </select>
          ) : (
            <div style={{ marginBottom: "10px", color: "#666" }}>
              未找到匹配的服务，尝试调整搜索或手动导入。
            </div>
          )}

          <div style={{ marginBottom: "15px", fontSize: "14px", color: "#444" }}>
            可通过搜索快速定位“trading bot”等关键字，或直接粘贴服务地址以导入。
          </div>

          <div style={{ marginBottom: "15px" }}>
            <label style={{ display: "block", marginBottom: "5px", fontSize: "14px" }}>
              直接输入服务地址
            </label>
            <div style={{ display: "flex", gap: "10px" }}>
              <input
                type="text"
                value={manualAddress}
                onChange={(e) => setManualAddress(e.target.value)}
                placeholder="0x..."
                style={{ flex: 1, padding: "5px" }}
              />
              <button
                onClick={handleManualImport}
                disabled={manualLoading || !manualAddress.trim()}
                style={{ padding: "5px 15px" }}
              >
                {manualLoading ? "导入中..." : "导入"}
              </button>
            </div>
            {manualError && (
              <div style={{ marginTop: "5px", color: "#dc3545", fontSize: "13px" }}>
                {manualError}
              </div>
            )}
          </div>

          {selectedProvider && (
            <div>
              <p>地址: {selectedProvider.address}</p>
              
              {/* 推理账户余额 */}
              <div style={{ 
                marginTop: "15px", 
                padding: "10px", 
                background: "#f8f9fa", 
                borderRadius: "4px",
                border: "1px solid #dee2e6"
              }}>
                <h3 style={{ margin: "0 0 10px 0", fontSize: "14px", fontWeight: "bold" }}>
                  推理账户余额
                </h3>
                {inferenceBalance ? (
                  <div style={{ fontSize: "14px" }}>
                    <p style={{ margin: "5px 0" }}>
                      可用: <strong>{inferenceBalance.available.toFixed(4)} A0GI</strong>
                    </p>
                    <p style={{ margin: "5px 0", fontSize: "12px", color: "#666" }}>
                      总分配: {inferenceBalance.total.toFixed(4)} A0GI
                      {inferenceBalance.locked > 0 && ` (锁定: ${inferenceBalance.locked.toFixed(4)})`}
                    </p>
                  </div>
                ) : (
                  <p style={{ fontSize: "14px", color: "#666" }}>加载中...</p>
                )}
                
                <div style={{ marginTop: "10px", display: "flex", gap: "10px", alignItems: "center" }}>
                  <input
                    type="number"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder="充值金额"
                    style={{ flex: 1, padding: "5px" }}
                    step="0.1"
                    min="0"
                  />
                  <button
                    onClick={depositToInference}
                    disabled={depositLoading || !depositAmount}
                    style={{ padding: "5px 15px", whiteSpace: "nowrap" }}
                  >
                    {depositLoading ? "充值中..." : "充值"}
                  </button>
                  <button
                    onClick={fetchInferenceBalance}
                    style={{ padding: "5px 10px" }}
                    title="刷新余额"
                  >
                    🔄
                  </button>
                </div>
                <p style={{ fontSize: "12px", color: "#666", marginTop: "8px", marginBottom: "0" }}>
                  💡 提示: 调用 AI 服务需要从推理账户扣费。请确保余额充足。
                </p>
              </div>

              <button
                onClick={verifyService}
                disabled={loading}
                style={{ padding: "5px 15px", marginTop: "15px" }}
              >
                {loading ? "验证中..." : "验证服务"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <p>加载中...</p>
      )}
    </div>
  );
}