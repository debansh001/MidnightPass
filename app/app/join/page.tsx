'use client';

import { useWallet } from '@/lib/WalletContext';
import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import {
  rsvp,
  checkIn,
  fetchPartyState,
  userAddressFromSession,
} from '@/lib/party';
import { generateSecret, loadSecret, saveSecret } from '@/lib/secret';
import TxCard, { TxRecord } from '@/components/TxCard';

export default function JoinPage() {
  const { session, busy: walletBusy } = useWallet();
  const [contractAddress, setContractAddress] = useState('');
  const [status, setStatus] = useState<Awaited<ReturnType<typeof fetchPartyState>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [txHistory, setTxHistory] = useState<TxRecord[]>([]);

  const isBusy = walletBusy || busy;

  const refresh = useCallback(async () => {
    if (!session || !contractAddress) return;
    try {
      setStatus(await fetchPartyState(session.config.indexerUri, contractAddress));
    } catch (e) {
      console.error(e);
    }
  }, [session, contractAddress]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function guard(label: string, fn: () => Promise<void>) {
    setBusy(true);
    const txId = Math.random().toString(36).substring(7);
    try {
      await fn();
      await refresh();
      setTxHistory(prev => [{ id: txId, type: label, status: 'success', timestamp: new Date() }, ...prev]);
    } catch (e) {
      setTxHistory(prev => [{ id: txId, type: label, status: 'error', error: String(e), timestamp: new Date() }, ...prev]);
    } finally {
      setBusy(false);
    }
  }

  const onRsvp = () => guard('RSVP', async () => {
    if (!session || !contractAddress) return;
    let secret = loadSecret('attendee', contractAddress);
    if (!secret) {
      secret = generateSecret();
      saveSecret('attendee', contractAddress, secret);
    }
    await rsvp(session, contractAddress, userAddressFromSession(session), secret);
  });

  const onCheckIn = () => guard('Check In', async () => {
    if (!session || !contractAddress) return;
    const secret = loadSecret('attendee', contractAddress);
    if (!secret) throw new Error('RSVP first — no attendee secret found for this contract');
    await checkIn(session, contractAddress, userAddressFromSession(session), secret);
  });

  if (!session) {
    return (
      <div className="w-full text-center mt-20">
        <p className="text-zinc-500 mb-4">You need to connect your wallet first.</p>
        <Link href="/app" className="text-brand hover:underline">← Back to Dashboard</Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto px-4 fade-in">
      <Link href="/app" className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-300 transition-colors mb-6">
        <span>←</span> Back to Dashboard
      </Link>

      <div className="glass-card w-full p-6 sm:p-10 relative overflow-hidden shadow-2xl border-t border-cyan-400/30">
        <div className="absolute top-0 right-0 w-64 h-64 bg-cyan-400/10 rounded-bl-full blur-[50px] pointer-events-none"></div>
        
        <div className="flex items-center gap-4 mb-8">
          <div className="w-12 h-12 rounded-xl bg-cyan-900/30 flex items-center justify-center text-2xl text-cyan-400">🎟️</div>
          <div>
            <h1 className="text-2xl font-display font-bold text-white">Join a Party</h1>
            <p className="text-sm text-zinc-400">Securely RSVP and check in at the door</p>
          </div>
        </div>

        <div className="space-y-8 relative z-10">
          {/* Contract Address Input */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-zinc-500 uppercase tracking-widest ml-1">Party Address</label>
            <div className="relative">
              <input value={contractAddress} onChange={(e) => setContractAddress(e.target.value.trim())}
                placeholder="Paste the contract address you got from the organizer..."
                className="glass-input w-full rounded-xl px-5 py-4 text-zinc-100 placeholder:text-zinc-600 focus:ring-1 focus:ring-cyan-400 font-mono text-sm" />
              {contractAddress && (
                <div className="absolute right-4 top-1/2 -translate-y-1/2">
                  <svg className="w-5 h-5 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              )}
            </div>
            {!contractAddress && (
              <p className="text-xs text-zinc-600 mt-2 ml-1">
                Note: You cannot join a party you organized on this browser.
              </p>
            )}
          </div>

          {/* Live Status Panel */}
          {status && (
            <div className="bg-gradient-to-br from-black/40 to-black/10 border border-cyan-400/20 p-6 rounded-2xl space-y-5 shadow-lg relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-cyan-400 to-brand"></div>
              <div className="flex justify-between items-center border-b border-white/5 pb-4">
                <span className="text-zinc-400 text-sm font-medium">Live Status</span>
                <span className="px-4 py-1.5 rounded-full bg-cyan-900/20 text-cyan-400 text-xs font-bold uppercase tracking-widest border border-cyan-400/20">
                  {status.partyState.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-6 text-center divide-x divide-white/5">
                <div className="pl-0">
                  <div className="text-3xl font-light text-zinc-100">{status.rsvpCount}<span className="text-zinc-600 text-base">/{status.maxListSize}</span></div>
                  <div className="text-[10px] sm:text-xs text-zinc-500 uppercase font-semibold mt-2">RSVPs</div>
                </div>
                <div>
                  <div className="text-3xl font-light text-zinc-100">{status.checkedInCount}</div>
                  <div className="text-[10px] sm:text-xs text-zinc-500 uppercase font-semibold mt-2">Checked In</div>
                </div>
                <div>
                  <div className="text-3xl font-light text-cyan-400">{status.entryFee}</div>
                  <div className="text-[10px] sm:text-xs text-zinc-500 uppercase font-semibold mt-2">Fee (Stars)</div>
                </div>
              </div>
            </div>
          )}

          {/* Attendee Controls */}
          {contractAddress && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
              <button type="button" onClick={onRsvp} disabled={isBusy || status?.partyState !== 'NOT_STARTED'}
                className="glow-button rounded-xl bg-brand/30 hover:bg-brand/50 px-4 py-5 font-bold tracking-wide border border-brand/40 disabled:opacity-30 text-lg transition-all text-purple-200">
                RSVP Now
              </button>
              <div className="relative group">
                <button type="button" onClick={onCheckIn} disabled={isBusy || status?.partyState !== 'STARTED'}
                  className="glow-button w-full rounded-xl bg-cyan-600/20 hover:bg-cyan-600/40 px-4 py-5 font-bold tracking-wide border border-cyan-400/40 disabled:opacity-30 text-lg transition-all text-cyan-200">
                  Check In
                </button>
                <div className="absolute -bottom-10 left-0 right-0 text-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
                  <span className="bg-black/80 text-cyan-200 text-xs px-3 py-1.5 rounded-md border border-cyan-400/30 whitespace-nowrap">
                    Pays {status?.entryFee ?? '?'} Stars & reveals identity
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {txHistory.length > 0 && (
        <div className="mt-8 space-y-3">
          <div className="flex justify-between items-center px-2">
            <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Transaction Log</h3>
            <button type="button" onClick={() => setTxHistory([])} className="text-[10px] text-zinc-700 hover:text-zinc-500 transition-colors">Clear</button>
          </div>
          {txHistory.map(tx => (
            <TxCard key={tx.id} tx={tx} network={session.config.networkId} />
          ))}
        </div>
      )}
    </div>
  );
}
