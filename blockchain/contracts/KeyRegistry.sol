// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title KeyRegistry
 * @dev Decentralized Public Key Registry and Message Audit Log for Sekurex.
 * Inviolable Rule: Zero Plaintext / No Raw Messages on Blockchain.
 * Only public keys and 32-byte SHA-256 message hashes are stored.
 */
contract KeyRegistry {
    // Mapping from user wallet address to their post-quantum public key (e.g. ML-KEM-768)
    mapping(address => bytes) private publicKeys;

    // Mapping from 32-byte message hash to the timestamp it was logged on-chain
    mapping(bytes32 => uint256) public messageAuditTrail;

    // Events
    event KeyRegistered(address indexed user, uint256 timestamp);
    event MessageHashLogged(
        bytes32 indexed messageHash,
        address indexed sender,
        address indexed recipient,
        uint256 timestamp
    );

    /**
     * @notice Registers or updates the post-quantum public key for the caller.
     * @param _pubKey The serialized public key bytes (e.g., 1,184 bytes for ML-KEM-768).
     */
    function registerPublicKey(bytes calldata _pubKey) external {
        require(_pubKey.length > 0, "Public key cannot be empty");
        publicKeys[msg.sender] = _pubKey;
        emit KeyRegistered(msg.sender, block.timestamp);
    }

    /**
     * @notice Retrieves the registered public key for a given user address.
     * @param _user The address of the user.
     * @return The public key bytes.
     */
    function getPublicKey(address _user) external view returns (bytes memory) {
        bytes memory key = publicKeys[_user];
        require(key.length > 0, "Public key not found");
        return key;
    }

    /**
     * @notice Logs a 32-byte SHA-256 digest of an encrypted message envelope for non-repudiation.
     * @param _hash The 32-byte SHA-256 hash of the ciphertext bundle.
     * @param _recipient The intended recipient's address.
     */
    function logMessageHash(bytes32 _hash, address _recipient) external {
        require(_hash != bytes32(0), "Invalid message hash");
        require(_recipient != address(0), "Invalid recipient address");
        messageAuditTrail[_hash] = block.timestamp;
        emit MessageHashLogged(_hash, msg.sender, _recipient, block.timestamp);
    }
}
