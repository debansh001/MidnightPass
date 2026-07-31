import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { FetchZkConfigProvider } from '@midnight-ntwrk/midnight-js-fetch-zk-config-provider';
import { setNetworkId } from '@midnight-ntwrk/midnight-js-network-id';

export type NetworkName = 'preprod' | 'preview';

// Single source of truth for network — change this, not any hardcoded
// 'preprod' string elsewhere in the app, if you target a different network.
export const DEFAULT_NETWORK: NetworkName = (process.env.NEXT_PUBLIC_NETWORK_ID as NetworkName) || 'preprod';
export const CRYPTO_NETWORK = 'testnet';
setNetworkId(CRYPTO_NETWORK);

export interface NetworkConfig {
  networkId: NetworkName;
  indexerUri: string;
  indexerWsUri: string;
  proofServerUri: string;
}

const NETWORKS: Record<NetworkName, NetworkConfig> = {
  preprod: {
    networkId: 'preprod',
    indexerUri: 'https://indexer.preprod.midnight.network/api/v1/graphql',
    indexerWsUri: 'wss://indexer.preprod.midnight.network/api/v1/graphql/ws',
    proofServerUri: 'https://proof-server.preprod.midnight.network',
  },
  preview: {
    networkId: 'preview',
    indexerUri: 'https://indexer.preview.midnight.network/api/v1/graphql',
    indexerWsUri: 'wss://indexer.preview.midnight.network/api/v1/graphql/ws',
    proofServerUri: 'https://proof-server.preview.midnight.network',
  },
};

export interface ConnectedSession {
  unshieldedAddress: string;
  config: NetworkConfig;
  providers: {
    walletProvider: any;
    zkConfigProvider: any;
    privateStateProvider: any;
    publicDataProvider: any;
  };
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function fromHex(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16);
  }
  return out;
}

// Wallet APIs return coin public keys in inconsistent shapes depending on
// wallet version — normalize all of them to a 32-byte Uint8Array.
export function coinPublicKeyToBytes(cpk: unknown): Uint8Array {
  if (cpk instanceof Uint8Array) return cpk;
  if (typeof cpk === 'string') return fromHex(cpk);
  if (Array.isArray(cpk)) return new Uint8Array(cpk);
  if (cpk && typeof cpk === 'object' && 'bytes' in (cpk as any)) {
    return coinPublicKeyToBytes((cpk as any).bytes);
  }
  throw new Error(`Unrecognized coin public key shape: ${JSON.stringify(cpk)}`);
}

export async function detectWallet(): Promise<any> {
  const w = (window as any).midnight;
  if (!w) throw new Error('No Midnight-compatible wallet found in window.midnight');
  if (w['1am']) return w['1am'];
  const first = Object.values(w)[0];
  if (!first) throw new Error('window.midnight is present but empty');
  return first;
}

function createPrivateStateProvider() {
  const store = new Map<string, unknown>();
  const contractAddresses = new Map<string, string>();
  const signingKeys = new Map<string, unknown>();
  return {
    async get(id: string) { return store.get(id) ?? null; },
    async set(id: string, state: unknown) { store.set(id, state); },
    async remove(id: string) { store.delete(id); },
    async setContractAddress(address: string) { contractAddresses.set('__current__', address); },
    async getContractAddress() { return contractAddresses.get('__current__') ?? null; },
    async setSigningKey(contractAddress: string, key: unknown) { signingKeys.set(contractAddress, key); },
    async getSigningKey(contractAddress: string) { return signingKeys.get(contractAddress) ?? null; },
  };
}

// The default indexer provider throws on `offset: null` against the
// preprod/preview indexer. This wraps it with a raw fetch that
// omits the offending field.
function createPatchedPublicDataProvider(queryUrl: string, subscriptionUrl: string) {
  const base = indexerPublicDataProvider(queryUrl, subscriptionUrl);
  return {
    ...base,
    async queryContractState(contractAddress: string) {
      const res = await fetch(queryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query ContractState($address: String!) {
              contractAction(address: $address) {
                state
              }
            }
          `,
          variables: { address: contractAddress },
        }),
      });
      const json = await res.json();
      const state = json?.data?.contractAction?.state;
      return state ? { state } : null;
    },
  };
}

export async function pollForState(
  queryUrl: string,
  contractAddress: string,
  { retries = 20, delayMs = 1500 }: { retries?: number; delayMs?: number } = {},
): Promise<string> {
  for (let i = 0; i < retries; i++) {
    const res = await fetch(queryUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query ContractState($address: String!) {
            contractAction(address: $address) { state }
          }
        `,
        variables: { address: contractAddress },
      }),
    });
    const json = await res.json();
    const state = json?.data?.contractAction?.state;
    if (state) return state as string;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  throw new Error(`Timed out waiting for contract state at ${contractAddress}`);
}

export async function createConnectedSession(
  walletApi: any,
  zkPath: string,
  network: NetworkName = DEFAULT_NETWORK,
): Promise<ConnectedSession> {
  setNetworkId(CRYPTO_NETWORK);
  const config = NETWORKS[network];
  let coinPublicKeyStr: string = '';
  let encPublicKeyStr: string = '';
  let unshieldedAddress: string = '';

  // Retry loop for the "Syncing" vulnerability
  let retries = 5;
  while (retries > 0) {
    try {
      if (typeof walletApi.getShieldedAddresses === 'function') {
        const shielded = await walletApi.getShieldedAddresses();
        const unshielded = await walletApi.getUnshieldedAddress();
        coinPublicKeyStr = shielded.shieldedCoinPublicKey;
        encPublicKeyStr = shielded.shieldedEncryptionPublicKey ?? coinPublicKeyStr;
        unshieldedAddress = unshielded.unshieldedAddress;
      } else {
        let state: any;
        if (typeof walletApi.state === 'function') {
          state = await walletApi.state();
        } else if (walletApi.state && typeof walletApi.state.subscribe === 'function') {
          state = await new Promise((resolve, reject) => {
            const sub = walletApi.state.subscribe({
              next: (val: any) => {
                resolve(val);
                setTimeout(() => sub.unsubscribe(), 0);
              },
              error: reject
            });
          });
        } else {
          state = walletApi.state;
        }
        coinPublicKeyStr = state.coinPublicKey;
        encPublicKeyStr = state.encryptionPublicKey ?? coinPublicKeyStr;
        unshieldedAddress = state.address ?? state.unshieldedAddress;
      }
      break; // Success, exit retry loop
    } catch (err: any) {
      if (retries === 1) throw err;
      retries--;
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  const coinPubBytes = coinPublicKeyToBytes(coinPublicKeyStr);
  const walletProvider = {
    coinPublicKey: coinPubBytes,
    getCoinPublicKey: async () => coinPublicKeyStr,
    getEncryptionPublicKey: async () => encPublicKeyStr,
    balanceTx: (tx: unknown) => {
      if (typeof walletApi.balanceTransaction === 'function') {
        return walletApi.balanceTransaction(tx);
      } else if (typeof walletApi.balanceUnsealedTransaction === 'function') {
        return walletApi.balanceUnsealedTransaction(tx, { payFees: true });
      } else {
        throw new Error("No balance transaction method found on walletApi");
      }
    },
    submitTx: (tx: unknown) => walletApi.submitTransaction(tx),
  };

  const zkConfigUrl = new URL(zkPath, window.location.origin).toString();
  const zkConfigProvider = new FetchZkConfigProvider(zkConfigUrl, fetch.bind(globalThis));
  const privateStateProvider = createPrivateStateProvider();
  const publicDataProvider = createPatchedPublicDataProvider(config.indexerUri, config.indexerWsUri);

  return {
    unshieldedAddress,
    config,
    providers: { walletProvider, zkConfigProvider, privateStateProvider, publicDataProvider },
  };
}
