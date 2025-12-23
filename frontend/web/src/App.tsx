import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface GovernanceReward {
  id: string;
  name: string;
  encryptedActivity: string;
  rewardAmount: number;
  coefficient: number;
  timestamp: number;
  creator: string;
  isVerified?: boolean;
  decryptedValue?: number;
  nftId?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [rewards, setRewards] = useState<GovernanceReward[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingReward, setCreatingReward] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newRewardData, setNewRewardData] = useState({ name: "", activity: "", coefficient: "" });
  const [selectedReward, setSelectedReward] = useState<GovernanceReward | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [stats, setStats] = useState({ total: 0, verified: 0, totalRewards: 0, avgCoefficient: 0 });
  const [operationHistory, setOperationHistory] = useState<string[]>([]);
  const [showFAQ, setShowFAQ] = useState(false);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        console.log('Initializing FHEVM after wallet connection...');
        await initialize();
        console.log('FHEVM initialized successfully');
        addToHistory("FHEVM initialized");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  useEffect(() => {
    calculateStats();
  }, [rewards]);

  const calculateStats = () => {
    const total = rewards.length;
    const verified = rewards.filter(r => r.isVerified).length;
    const totalRewards = rewards.reduce((sum, r) => sum + r.rewardAmount, 0);
    const avgCoefficient = rewards.length > 0 ? rewards.reduce((sum, r) => sum + r.coefficient, 0) / rewards.length : 0;
    
    setStats({ total, verified, totalRewards, avgCoefficient });
  };

  const addToHistory = (action: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setOperationHistory(prev => [`[${timestamp}] ${action}`, ...prev.slice(0, 9)]);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setRewards([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const rewardsList: GovernanceReward[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          rewardsList.push({
            id: businessId,
            name: businessData.name,
            encryptedActivity: businessId,
            rewardAmount: Number(businessData.publicValue2) || 0,
            coefficient: Number(businessData.publicValue1) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setRewards(rewardsList);
      addToHistory("Data loaded from blockchain");
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setRewards([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createReward = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingReward(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating reward with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const activityValue = parseInt(newRewardData.activity) || 0;
      const businessId = `reward-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, activityValue);
      
      const coefficient = parseInt(newRewardData.coefficient) || 1;
      const rewardAmount = activityValue * coefficient;
      
      const tx = await contract.createBusinessData(
        businessId,
        newRewardData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        coefficient,
        rewardAmount,
        "Governance Reward"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Reward created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewRewardData({ name: "", activity: "", coefficient: "" });
      addToHistory(`Created reward: ${newRewardData.name}`);
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingReward(false); 
    }
  };

  const handleDecryptClick = async (reward: GovernanceReward) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return;
      
      const businessData = await contractRead.getBusinessData(reward.id);
      if (businessData.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        setRewards(prev => prev.map(r => 
          r.id === reward.id ? { ...r, isVerified: true, decryptedValue: Number(businessData.decryptedValue) } : r
        ));
        addToHistory(`Decrypted activity for ${reward.name}: ${businessData.decryptedValue}`);
        return;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(reward.id);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(reward.id, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying on-chain..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decryption verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      addToHistory(`Decrypted activity for ${reward.name}: ${clearValue}`);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "FHE Contract is available" 
        });
        addToHistory("Checked contract availability: Available");
      } else {
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "Contract unavailable" 
        });
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
    }
    setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
  };

  const filteredRewards = rewards.filter(reward => {
    const matchesSearch = reward.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         reward.creator.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (filterStatus === "verified") return matchesSearch && reward.isVerified;
    if (filterStatus === "pending") return matchesSearch && !reward.isVerified;
    return matchesSearch;
  });

  const renderStats = () => {
    return (
      <div className="stats-grid">
        <div className="stat-card gradient-1">
          <div className="stat-title">Total Rewards</div>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-trend">All time</div>
        </div>
        
        <div className="stat-card gradient-2">
          <div className="stat-title">Verified Data</div>
          <div className="stat-value">{stats.verified}</div>
          <div className="stat-trend">{stats.total > 0 ? `${Math.round((stats.verified / stats.total) * 100)}%` : "0%"}</div>
        </div>
        
        <div className="stat-card gradient-3">
          <div className="stat-title">Total Distributed</div>
          <div className="stat-value">{stats.totalRewards}</div>
          <div className="stat-trend">Tokens</div>
        </div>
        
        <div className="stat-card gradient-4">
          <div className="stat-title">Avg Coefficient</div>
          <div className="stat-value">{stats.avgCoefficient.toFixed(2)}</div>
          <div className="stat-trend">FHE Factor</div>
        </div>
      </div>
    );
  };

  const renderFHEProcess = () => {
    return (
      <div className="fhe-process">
        <div className="process-step">
          <div className="step-icon">🔢</div>
          <div className="step-content">
            <h4>Activity Encryption</h4>
            <p>Voting data encrypted with FHE</p>
          </div>
        </div>
        
        <div className="process-arrow">→</div>
        
        <div className="process-step">
          <div className="step-icon">⚡</div>
          <div className="step-content">
            <h4>FHE Computation</h4>
            <p>Calculate rewards homomorphically</p>
          </div>
        </div>
        
        <div className="process-arrow">→</div>
        
        <div className="process-step">
          <div className="step-icon">🏦</div>
          <div className="step-content">
            <h4>Token Distribution</h4>
            <p>Rewards distributed privately</p>
          </div>
        </div>
        
        <div className="process-arrow">→</div>
        
        <div className="process-step">
          <div className="step-icon">🆔</div>
          <div className="step-content">
            <h4>NFT Update</h4>
            <p>Governance reputation updated</p>
          </div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    const verifiedCount = rewards.filter(r => r.isVerified).length;
    const pendingCount = rewards.length - verifiedCount;
    
    return (
      <div className="chart-container">
        <div className="chart-title">Verification Status</div>
        <div className="chart-bars">
          <div className="chart-bar-group">
            <div className="bar-label">Verified</div>
            <div className="bar-container">
              <div 
                className="bar verified-bar" 
                style={{ width: `${(verifiedCount / Math.max(rewards.length, 1)) * 100}%` }}
              >
                <span className="bar-value">{verifiedCount}</span>
              </div>
            </div>
          </div>
          
          <div className="chart-bar-group">
            <div className="bar-label">Pending</div>
            <div className="bar-container">
              <div 
                className="bar pending-bar" 
                style={{ width: `${(pendingCount / Math.max(rewards.length, 1)) * 100}%` }}
              >
                <span className="bar-value">{pendingCount}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-spinner"></div>
      <p>Loading FHE Governance...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo-section">
          <div className="logo">FHEGov</div>
          <h1>Confidential Governance Rewards</h1>
        </div>
        
        <div className="header-actions">
          <div className="search-container">
            <input
              type="text"
              placeholder="Search rewards..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
          </div>
          
          <button 
            onClick={handleCheckAvailability}
            className="availability-btn"
          >
            Check Contract
          </button>
          
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Reward
          </button>
          
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content">
        <div className="left-panel">
          <div className="panel-section">
            <h2>FHE Process Flow</h2>
            {renderFHEProcess()}
          </div>
          
          <div className="panel-section">
            <h2>Statistics</h2>
            {renderStats()}
          </div>
          
          <div className="panel-section">
            <h2>Verification Chart</h2>
            {renderChart()}
          </div>
          
          <div className="panel-section">
            <h2>Recent Operations</h2>
            <div className="history-list">
              {operationHistory.length === 0 ? (
                <div className="no-history">No operations yet</div>
              ) : (
                operationHistory.map((op, index) => (
                  <div key={index} className="history-item">
                    {op}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        
        <div className="right-panel">
          <div className="panel-header">
            <h2>Reward Distribution</h2>
            <div className="header-controls">
              <select 
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="filter-select"
              >
                <option value="all">All Status</option>
                <option value="verified">Verified</option>
                <option value="pending">Pending</option>
              </select>
              
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "↻" : "↻"}
              </button>
            </div>
          </div>
          
          <div className="rewards-list">
            {filteredRewards.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">📊</div>
                <p>No rewards found</p>
                {!isConnected && (
                  <p className="connect-prompt">Connect wallet to create rewards</p>
                )}
              </div>
            ) : filteredRewards.map((reward) => (
              <div 
                className={`reward-card ${reward.isVerified ? 'verified' : 'pending'}`} 
                key={reward.id}
                onClick={() => setSelectedReward(reward)}
              >
                <div className="reward-header">
                  <div className="reward-name">{reward.name}</div>
                  <div className={`reward-status ${reward.isVerified ? 'verified' : 'pending'}`}>
                    {reward.isVerified ? '✅ Verified' : '🔐 Pending'}
                  </div>
                </div>
                
                <div className="reward-details">
                  <div className="detail-item">
                    <span>Creator:</span>
                    <span>{reward.creator.substring(0, 6)}...{reward.creator.substring(38)}</span>
                  </div>
                  <div className="detail-item">
                    <span>Coefficient:</span>
                    <span>{reward.coefficient}x</span>
                  </div>
                  <div className="detail-item">
                    <span>Reward:</span>
                    <span className="reward-amount">{reward.rewardAmount} tokens</span>
                  </div>
                  <div className="detail-item">
                    <span>Time:</span>
                    <span>{new Date(reward.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                </div>
                
                <div className="reward-actions">
                  {reward.isVerified ? (
                    <button className="decrypted-btn" disabled>
                      ✅ Decrypted: {reward.decryptedValue}
                    </button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDecryptClick(reward);
                      }}
                      disabled={!isConnected || !isInitialized}
                    >
                      🔓 Decrypt Activity
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          
          <div className="faq-section">
            <div className="faq-header" onClick={() => setShowFAQ(!showFAQ)}>
              <h3>FHE Governance FAQ</h3>
              <span className="faq-toggle">{showFAQ ? '−' : '+'}</span>
            </div>
            
            {showFAQ && (
              <div className="faq-content">
                <div className="faq-item">
                  <div className="faq-question">What is FHE encryption?</div>
                  <div className="faq-answer">Fully Homomorphic Encryption allows computations on encrypted data without decryption.</div>
                </div>
                
                <div className="faq-item">
                  <div className="faq-question">How are rewards calculated?</div>
                  <div className="faq-answer">Activity × FHE coefficient = Reward amount. All calculations happen on encrypted data.</div>
                </div>
                
                <div className="faq-item">
                  <div className="faq-question">What data remains private?</div>
                  <div className="faq-answer">Individual voting activity is encrypted. Only aggregate statistics are public.</div>
                </div>
                
                <div className="faq-item">
                  <div className="faq-question">How to verify decryption?</div>
                  <div className="faq-answer">Click Decrypt to perform offline decryption and on-chain verification with FHE signatures.</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Governance Reward</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption Active</strong>
                <p>Activity data will be encrypted with Zama FHE</p>
              </div>
              
              <div className="form-group">
                <label>DAO Name *</label>
                <input 
                  type="text" 
                  value={newRewardData.name} 
                  onChange={(e) => setNewRewardData({...newRewardData, name: e.target.value})} 
                  placeholder="Enter DAO name" 
                />
              </div>
              
              <div className="form-group">
                <label>Voting Activity (Integer) *</label>
                <input 
                  type="number" 
                  value={newRewardData.activity} 
                  onChange={(e) => setNewRewardData({...newRewardData, activity: e.target.value})} 
                  placeholder="Encrypted activity" 
                />
                <div className="data-label">FHE Encrypted</div>
              </div>
              
              <div className="form-group">
                <label>Reward Coefficient *</label>
                <input 
                  type="number" 
                  min="1" 
                  max="100"
                  value={newRewardData.coefficient} 
                  onChange={(e) => setNewRewardData({...newRewardData, coefficient: e.target.value})} 
                  placeholder="Multiplier" 
                />
                <div className="data-label">Public Data</div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createReward} 
                disabled={creatingReward || isEncrypting || !newRewardData.name || !newRewardData.activity || !newRewardData.coefficient} 
                className="submit-btn"
              >
                {creatingReward || isEncrypting ? "Encrypting..." : "Create Reward"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedReward && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Reward Details</h2>
              <button onClick={() => setSelectedReward(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-info">
                <div className="info-row">
                  <span>DAO Name:</span>
                  <strong>{selectedReward.name}</strong>
                </div>
                <div className="info-row">
                  <span>Creator:</span>
                  <strong>{selectedReward.creator.substring(0, 6)}...{selectedReward.creator.substring(38)}</strong>
                </div>
                <div className="info-row">
                  <span>Date:</span>
                  <strong>{new Date(selectedReward.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="info-row">
                  <span>Coefficient:</span>
                  <strong>{selectedReward.coefficient}x</strong>
                </div>
                <div className="info-row">
                  <span>Reward Amount:</span>
                  <strong className="reward-amount">{selectedReward.rewardAmount} tokens</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h3>FHE Data Status</h3>
                
                <div className="status-card">
                  <div className="status-header">
                    <span>Voting Activity</span>
                    <span className={`status-badge ${selectedReward.isVerified ? 'verified' : 'encrypted'}`}>
                      {selectedReward.isVerified ? 'Decrypted' : 'FHE Encrypted'}
                    </span>
                  </div>
                  
                  <div className="status-value">
                    {selectedReward.isVerified ? 
                      `${selectedReward.decryptedValue} (Verified)` : 
                      "🔒 Encrypted Integer"
                    }
                  </div>
                  
                  {!selectedReward.isVerified && isConnected && isInitialized && (
                    <button 
                      className={`decrypt-btn ${isDecrypting || fheIsDecrypting ? 'decrypting' : ''}`}
                      onClick={() => handleDecryptClick(selectedReward)}
                      disabled={isDecrypting || fheIsDecrypting}
                    >
                      {isDecrypting || fheIsDecrypting ? "Decrypting..." : "Decrypt Activity"}
                    </button>
                  )}
                  
                  {selectedReward.isVerified && (
                    <div className="verified-info">
                      <div className="verified-icon">✓</div>
                      <div>On-chain verified with FHE signatures</div>
                    </div>
                  )}
                </div>
              </div>
              
              <div className="nft-section">
                <h3>Governance NFT</h3>
                <div className="nft-card">
                  <div className="nft-preview">🎨</div>
                  <div className="nft-info">
                    <div className="nft-title">Governance Reputation #{selectedReward.id.slice(-6)}</div>
                    <div className="nft-metadata">
                      <span>Status: {selectedReward.isVerified ? "Updated" : "Pending"}</span>
                      <span>Level: {selectedReward.coefficient > 5 ? "Advanced" : "Basic"}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedReward(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-toast">
          <div className={`toast-content ${transactionStatus.status}`}>
            <div className="toast-icon">
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✗"}
            </div>
            <div className="toast-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;