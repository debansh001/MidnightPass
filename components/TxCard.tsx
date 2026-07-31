import React from 'react';

export type TxRecord = {
  id: string;
  type: string;
  status: 'pending' | 'success' | 'error';
  error?: string;
  timestamp: Date;
};

export default function TxCard({ tx, network }: { tx: TxRecord; network: string }) {
  const isError = tx.status === 'error';
  const isSuccess = tx.status === 'success';

  return (
    <div className={`p-4 rounded-xl border ${isError ? 'border-danger/30 bg-danger/10' : 'border-success/30 bg-success/10'} fade-in flex items-start gap-4 shadow-sm`}>
      <div className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${isError ? 'bg-danger/20 text-danger' : 'bg-success/20 text-success'}`}>
        {isError ? '✗' : '✓'}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h4 className={`text-sm font-bold ${isError ? 'text-danger-200' : 'text-emerald-200'} uppercase tracking-widest truncate`}>
            {tx.type}
          </h4>
          <span className="text-[10px] text-zinc-500 font-mono shrink-0">
            {tx.timestamp.toLocaleTimeString()}
          </span>
        </div>
        
        {isError && tx.error && (
          <div className="text-xs text-danger/80 mt-2 font-mono break-words leading-relaxed">
            {tx.error}
          </div>
        )}

        {isSuccess && network === 'preview' && (
          <div className="mt-2 text-xs">
            <a href="https://explorer.preview.midnight.network/" target="_blank" rel="noreferrer" 
               className="inline-flex items-center gap-1 text-emerald-400/80 hover:text-emerald-300 transition-colors">
              <span>View on Explorer</span>
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
