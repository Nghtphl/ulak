// Hand-written ABIs for contracts we do not compile, limited to what the app uses.

/** Circle FiatToken v2.2 (Fuji USDC 0x5425…Bc65): read-only parts used for EIP-3009. */
export const usdcAbi = [
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "version", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  {
    type: "function",
    name: "DOMAIN_SEPARATOR",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bytes32" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "authorizationState",
    stateMutability: "view",
    inputs: [
      { name: "authorizer", type: "address" },
      { name: "nonce", type: "bytes32" },
    ],
    outputs: [{ type: "bool" }],
  },
] as const;

/** Subnet-EVM txAllowList precompile (0x0200…0002). Roles: 0 None, 1 Enabled, 2 Admin, 3 Manager. */
export const txAllowListAbi = [
  {
    type: "function",
    name: "readAllowList",
    stateMutability: "view",
    inputs: [{ name: "addr", type: "address" }],
    outputs: [{ name: "role", type: "uint256" }],
  },
] as const;

/** TeleporterMessenger v1 (icm-contracts v1.0.9 ITeleporterMessenger.sol): the send event only. */
export const teleporterAbi = [
  {
    type: "event",
    name: "SendCrossChainMessage",
    inputs: [
      { name: "messageID", type: "bytes32", indexed: true },
      { name: "destinationBlockchainID", type: "bytes32", indexed: true },
      {
        name: "message",
        type: "tuple",
        indexed: false,
        components: [
          { name: "messageNonce", type: "uint256" },
          { name: "originSenderAddress", type: "address" },
          { name: "destinationBlockchainID", type: "bytes32" },
          { name: "destinationAddress", type: "address" },
          { name: "requiredGasLimit", type: "uint256" },
          { name: "allowedRelayerAddresses", type: "address[]" },
          {
            name: "receipts",
            type: "tuple[]",
            components: [
              { name: "receivedMessageNonce", type: "uint256" },
              { name: "relayerRewardAddress", type: "address" },
            ],
          },
          { name: "message", type: "bytes" },
        ],
      },
      {
        name: "feeInfo",
        type: "tuple",
        indexed: false,
        components: [
          { name: "feeTokenAddress", type: "address" },
          { name: "amount", type: "uint256" },
        ],
      },
    ],
  },
] as const;

/** ICTT ITokenTransferrer events emitted by NativeTokenRemote after a sendAndCall delivery. */
export const tokenTransferrerCallAbi = [
  {
    type: "event",
    name: "CallSucceeded",
    inputs: [
      { name: "recipientContract", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "CallFailed",
    inputs: [
      { name: "recipientContract", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
] as const;
