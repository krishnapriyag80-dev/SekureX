const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log("==================================================");
  console.log("Sekurex: Deploying KeyRegistry Smart Contract");
  console.log("==================================================");

  const [deployer, aliceSigner, bobSigner, carolSigner] = await hre.ethers.getSigners();
  console.log("Deployer address:", deployer.address);

  const KeyRegistry = await hre.ethers.getContractFactory("KeyRegistry");
  const keyRegistry = await KeyRegistry.deploy();
  await keyRegistry.waitForDeployment();

  const contractAddress = await keyRegistry.getAddress();
  console.log(">>> KeyRegistry deployed successfully to:", contractAddress);

  const network = await hre.ethers.provider.getNetwork();
  console.log("Network Name:", network.name, "| Chain ID:", network.chainId.toString());

  // Extract artifact ABI
  const artifactPath = path.join(__dirname, "../artifacts/contracts/KeyRegistry.sol/KeyRegistry.json");
  let artifact = {};
  if (fs.existsSync(artifactPath)) {
    artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  }

  const exportData = {
    address: contractAddress,
    chainId: Number(network.chainId),
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    abi: artifact.abi || []
  };

  // Write to frontend/src/contracts/KeyRegistry.json
  const frontendContractsDir = path.join(__dirname, "../../frontend/src/contracts");
  if (!fs.existsSync(frontendContractsDir)) {
    fs.mkdirSync(frontendContractsDir, { recursive: true });
  }

  const outputPath = path.join(frontendContractsDir, "KeyRegistry.json");
  fs.writeFileSync(outputPath, JSON.stringify(exportData, null, 2), "utf8");
  console.log(">>> Saved contract config & ABI to:", outputPath);

  console.log("==================================================");
  console.log("KeyRegistry Deployment Complete!");
  console.log("==================================================");
}

main().catch((error) => {
  console.error("Deployment failed:", error);
  process.exitCode = 1;
});
