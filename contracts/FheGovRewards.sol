pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FheGovRewards is ZamaEthereumConfig {
    
    struct GovernanceData {
        string daoName;                    
        euint32 encryptedActivity;        
        uint256 publicVoteCount;          
        uint256 publicProposalCount;      
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedActivity; 
        bool isVerified; 
    }
    

    mapping(string => GovernanceData) public governanceData;
    
    string[] public daoIds;
    
    event GovernanceDataCreated(string indexed daoId, address indexed creator);
    event DecryptionVerified(string indexed daoId, uint32 decryptedActivity);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createGovernanceData(
        string calldata daoId,
        string calldata daoName,
        externalEuint32 encryptedActivity,
        bytes calldata inputProof,
        uint256 publicVoteCount,
        uint256 publicProposalCount,
        string calldata description
    ) external {
        require(bytes(governanceData[daoId].daoName).length == 0, "Governance data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedActivity, inputProof)), "Invalid encrypted input");
        
        governanceData[daoId] = GovernanceData({
            daoName: daoName,
            encryptedActivity: FHE.fromExternal(encryptedActivity, inputProof),
            publicVoteCount: publicVoteCount,
            publicProposalCount: publicProposalCount,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedActivity: 0,
            isVerified: false
        });
        
        FHE.allowThis(governanceData[daoId].encryptedActivity);
        
        FHE.makePubliclyDecryptable(governanceData[daoId].encryptedActivity);
        
        daoIds.push(daoId);
        
        emit GovernanceDataCreated(daoId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata daoId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(governanceData[daoId].daoName).length > 0, "Governance data does not exist");
        require(!governanceData[daoId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(governanceData[daoId].encryptedActivity);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        governanceData[daoId].decryptedActivity = decodedValue;
        governanceData[daoId].isVerified = true;
        
        emit DecryptionVerified(daoId, decodedValue);
    }
    
    function getEncryptedActivity(string calldata daoId) external view returns (euint32) {
        require(bytes(governanceData[daoId].daoName).length > 0, "Governance data does not exist");
        return governanceData[daoId].encryptedActivity;
    }
    
    function getGovernanceData(string calldata daoId) external view returns (
        string memory daoName,
        uint256 publicVoteCount,
        uint256 publicProposalCount,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedActivity
    ) {
        require(bytes(governanceData[daoId].daoName).length > 0, "Governance data does not exist");
        GovernanceData storage data = governanceData[daoId];
        
        return (
            data.daoName,
            data.publicVoteCount,
            data.publicProposalCount,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedActivity
        );
    }
    
    function getAllDaoIds() external view returns (string[] memory) {
        return daoIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}